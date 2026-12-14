# SPDX-License-Identifier: Apache-2.0
from __future__ import annotations

from pathlib import Path
from unittest.mock import Mock

import pytest
from app.api import job_hunt
from app.services.job_hunt.cities import CITY_CATALOG_TTL, CityCatalog, parse_city_catalog
from app.services.sites.boss_city import CITY_ENDPOINT, DEFAULT_TIMEOUT_SECONDS
from fastapi import FastAPI
from fastapi.testclient import TestClient

PAYLOAD = {
    "code": 0,
    "zpData": {
        "hotCityList": [{"code": 101280100, "name": "广州"}],
        "cityList": [
            {
                "name": "广东",
                "subLevelModelList": [
                    {"code": 101280100, "name": "广州", "pinyin": "guangzhou"},
                    {"code": 101281501, "name": "东莞"},
                ],
            }
        ],
        "locationCity": {"code": 101281501, "name": "东莞"},
    },
}


@pytest.fixture
def cache_path(tmp_path: Path) -> Path:
    return tmp_path / "catalog" / "boss_cities.json"


def _client(monkeypatch: pytest.MonkeyPatch, catalog: CityCatalog) -> TestClient:
    monkeypatch.setattr(job_hunt, "city_catalog", catalog)
    app = FastAPI()
    app.include_router(job_hunt.router)
    return TestClient(app)


def test_catalog_merges_hot_and_province_nodes_with_search_metadata():
    nationwide, guangzhou, dongguan = parse_city_catalog(PAYLOAD)
    assert nationwide.name == "全国" and nationwide.hot
    assert guangzhou.model_dump() == {
        "code": "101280100",
        "name": "广州",
        "pinyin": "guangzhou",
        "initials": "gz",
        "province": "广东",
        "hot": True,
    }
    assert (dongguan.pinyin, dongguan.initials, dongguan.province, dongguan.hot) == (
        "dongguan",
        "dg",
        "广东",
        False,
    )


def test_memory_and_disk_hits_avoid_fetch_and_disk_hit_refills_memory(cache_path: Path):
    fetcher = Mock(return_value=PAYLOAD)
    catalog = CityCatalog(cache_path=cache_path, fetcher=fetcher)
    remote = catalog.get()
    assert remote.source == "remote"
    assert list(cache_path.parent.iterdir()) == [cache_path]
    assert catalog.get().source == "memory"
    fetcher.assert_called_once_with(CITY_ENDPOINT, DEFAULT_TIMEOUT_SECONDS)

    restarted = CityCatalog(cache_path=cache_path, fetcher=fetcher)
    disk = restarted.get()
    assert disk.source == "disk"
    assert disk.cities == remote.cities
    assert disk.fetched_at == remote.fetched_at
    assert restarted.get().source == "memory"
    assert fetcher.call_count == 1


def test_memory_and_disk_expire_at_thirty_days(cache_path: Path):
    clock = Mock(return_value=1.0)
    fetcher = Mock(return_value=PAYLOAD)
    catalog = CityCatalog(cache_path=cache_path, fetcher=fetcher, clock=clock)
    catalog.get()
    clock.return_value = CITY_CATALOG_TTL
    assert catalog.get().source == "memory"
    clock.return_value += 1
    updated = catalog.get()
    assert updated.source == "remote"
    assert updated.fetched_at == clock.return_value
    assert fetcher.call_count == 2


def test_offline_route_keeps_expired_disk_catalog(
    cache_path: Path, monkeypatch: pytest.MonkeyPatch
):
    clock = Mock(return_value=1.0)
    fetcher = Mock(return_value=PAYLOAD)
    catalog = CityCatalog(cache_path=cache_path, fetcher=fetcher, clock=clock)
    saved = catalog.get()
    clock.return_value += CITY_CATALOG_TTL
    fetcher.side_effect = OSError("offline")

    with _client(monkeypatch, catalog) as client:
        response = client.get("/api/job-hunt/cities")
    assert response.status_code == 200
    assert response.json() == {
        "source": "stale_cache",
        "cities": [city.model_dump() for city in saved.cities],
        "fetched_at": saved.fetched_at,
    }


@pytest.mark.parametrize("corrupt_cache", [False, True])
def test_offline_route_without_usable_disk_returns_fifteen_hot_cities(
    cache_path: Path, monkeypatch: pytest.MonkeyPatch, corrupt_cache: bool
):
    if corrupt_cache:
        cache_path.parent.mkdir()
        cache_path.write_bytes(b'{"cities":')
    fetcher = Mock(side_effect=OSError("offline"))
    catalog = CityCatalog(cache_path=cache_path, fetcher=fetcher)
    with _client(monkeypatch, catalog) as client:
        response = client.get("/api/job-hunt/cities")

    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "fallback"
    assert data["fetched_at"] is None
    assert len(data["cities"]) == 15
    assert data["cities"][0]["name"] == "全国"
    assert all(city["hot"] and city["pinyin"] and city["initials"] for city in data["cities"])


def test_refresh_query_bypasses_fresh_cache(cache_path: Path, monkeypatch: pytest.MonkeyPatch):
    fetcher = Mock(return_value=PAYLOAD)
    catalog = CityCatalog(cache_path=cache_path, fetcher=fetcher)
    with _client(monkeypatch, catalog) as client:
        assert client.get("/api/job-hunt/cities").json()["source"] == "remote"
        assert client.get("/api/job-hunt/cities?refresh=false").json()["source"] == "memory"
        assert client.get("/api/job-hunt/cities?refresh=true").json()["source"] == "remote"
    assert fetcher.call_count == 2
