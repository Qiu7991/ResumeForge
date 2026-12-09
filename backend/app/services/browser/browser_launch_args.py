# SPDX-License-Identifier: Apache-2.0
"""Arguments for launching the dedicated browser and its bundled job extension."""

from pathlib import Path
from typing import Any

from .window_args import window_position_args


def build_launch_args(
    browser: Path,
    port: int,
    profile_dir: Path,
    *,
    background: bool,
    bounds: dict[str, Any] | None,
    dock: dict[str, Any] | None,
) -> list[str]:
    # 参数用列表传递、shell=False：不经过 shell，路径含空格也不会被拆开。
    args = [
        str(browser),
        f"--remote-debugging-port={port}",
        "--remote-debugging-address=127.0.0.1",
        f"--user-data-dir={profile_dir}",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    # 随应用分发的「收录当前岗位」扩展：浏览器由应用拉起，直接挂载即可
    # （目录里没有 manifest.json 时返回空列表，不影响普通启动）。
    extension_dir = Path(__file__).resolve().parent / "extension"
    if (extension_dir / "manifest.json").is_file():
        args.extend(
            [
                f"--load-extension={extension_dir}",
                f"--disable-extensions-except={extension_dir}",
                "--disable-features=DisableLoadExtensionCommandLineSwitch",
            ]
        )
    args.extend(
        [
            "--new-window",
            *window_position_args(background, bounds=bounds, dock=dock),
            "about:blank",
        ]
    )
    return args
