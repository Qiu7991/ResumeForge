# SPDX-License-Identifier: Apache-2.0
"""三层城市目录的后端：内存、临时目录磁盘缓存与 BOSS 上游。"""

from __future__ import annotations

import logging
import os
import tempfile
import time
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from threading import Lock
from typing import Any, Literal

from pydantic import BaseModel, Field
from pypinyin import lazy_pinyin

from ..sites.boss_city import (
    _BOOTSTRAP_CODES,
    CITY_ENDPOINT,
    DEFAULT_TIMEOUT_SECONDS,
    MAX_CITY_RESPONSE_BYTES,
    CityFetcher,
    CityNode,
    CityResolutionError,
    fetch_city_payload,
    parse_city_nodes,
)

CITY_CATALOG_TTL = 30 * 24 * 60 * 60
NATIONWIDE_CODE = _BOOTSTRAP_CODES["全国"]
_logger = logging.getLogger(__name__)

CatalogSource = Literal["memory", "disk", "remote", "stale_cache", "fallback"]


class CityEntry(BaseModel):
    code: str = Field(pattern=r"^[0-9]{9}$")
    name: str = Field(min_length=1)
    pinyin: str = Field(min_length=1)
    initials: str = Field(min_length=1)
    province: str
    hot: bool


class CachedCatalog(BaseModel):
    fetched_at: float = Field(gt=0, allow_inf_nan=False)
    cities: tuple[CityEntry, ...] = Field(min_length=1)


class CityCatalogResult(BaseModel):
    cities: tuple[CityEntry, ...]
    source: CatalogSource
    fetched_at: float | None = None


def _entry(node: CityNode) -> CityEntry:
    syllables = lazy_pinyin(node.name)
    return CityEntry(
        code=node.code,
        name=node.name,
        pinyin=node.pinyin.lower() or "".join(syllables),
        initials=node.initials.lower() or "".join(part[0] for part in syllables),
        province=node.province,
        hot=node.hot,
    )


_FALLBACK = tuple(
    _entry(CityNode(code, name, "", "", "", True)) for name, code in _BOOTSTRAP_CODES.items()
)


def parse_city_catalog(payload: Any) -> tuple[CityEntry, ...]:
    """按上游顺序按编码去重，合并热门城市与城市树中的元数据。"""
    by_code: dict[str, CityNode] = {}
    for node in parse_city_nodes(payload):
        previous = by_code.get(node.code)
        by_code[node.code] = (
            replace(
                previous,
                pinyin=node.pinyin or previous.pinyin,
                initials=node.initials or previous.initials,
                province=node.province or previous.province,
                hot=node.hot or previous.hot,
            )
            if previous
            else node
        )
    if not by_code.keys() - {NATIONWIDE_CODE}:
        raise CityResolutionError("BOSS 城市接口没有返回可用城市")
    nationwide = by_code.pop(NATIONWIDE_CODE, None)
    return (
        _entry(replace(nationwide, hot=True)) if nationwide else _FALLBACK[0],
        *(_entry(node) for node in by_code.values()),
    )


class CityCatalog:
    def __init__(
        self,
        *,
        cache_path: Path | None = None,
        fetcher: CityFetcher = fetch_city_payload,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._cache_path = cache_path or (
            Path(tempfile.gettempdir()) / "jobforge" / "boss_cities_cache.json"
        )
        self._fetcher = fetcher
        self._clock = clock
        self._memory: CachedCatalog | None = None
        self._lock = Lock()

    def _read_disk(self) -> CachedCatalog | None:
        try:
            with self._cache_path.open("rb") as file:
                raw = file.read(MAX_CITY_RESPONSE_BYTES + 1)
            if len(raw) <= MAX_CITY_RESPONSE_BYTES:
                return CachedCatalog.model_validate_json(raw)
        except (OSError, ValueError):
            pass
        return None

    def _write_disk(self, catalog: CachedCatalog) -> None:
        temporary: Path | None = None
        try:
            parent = self._cache_path.parent
            parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=parent, delete=False) as file:
                temporary = Path(file.name)
                file.write(catalog.model_dump_json().encode("utf-8"))
            os.replace(temporary, self._cache_path)
        except OSError:
            _logger.warning("无法写入 BOSS 城市目录缓存", exc_info=True)
        finally:
            if temporary is not None:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    _logger.debug("无法清理 BOSS 城市目录临时文件", exc_info=True)

    def _fresh(self, catalog: CachedCatalog | None) -> bool:
        return catalog is not None and 0 <= self._clock() - catalog.fetched_at < CITY_CATALOG_TTL

    @staticmethod
    def _result(catalog: CachedCatalog, source: CatalogSource) -> CityCatalogResult:
        return CityCatalogResult(
            cities=catalog.cities, source=source, fetched_at=catalog.fetched_at
        )

    def get(self, *, refresh: bool = False) -> CityCatalogResult:
        with self._lock:
            if not refresh and self._memory is not None and self._fresh(self._memory):
                return self._result(self._memory, "memory")
            disk = self._read_disk()
            if not refresh and disk is not None and self._fresh(disk):
                self._memory = disk
                return self._result(disk, "disk")
            try:
                cities = parse_city_catalog(self._fetcher(CITY_ENDPOINT, DEFAULT_TIMEOUT_SECONDS))
                catalog = CachedCatalog(cities=cities, fetched_at=self._clock())
            except Exception:
                _logger.debug("无法刷新 BOSS 城市目录", exc_info=True)
                if disk is not None:
                    return self._result(disk, "stale_cache")
                return CityCatalogResult(cities=_FALLBACK, source="fallback")
            self._memory = catalog
            self._write_disk(catalog)
            return self._result(catalog, "remote")


city_catalog = CityCatalog()
