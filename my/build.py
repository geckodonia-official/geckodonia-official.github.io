#!/usr/bin/env python3
"""게코도니아 /my/ 프론트 빌드 — src/*.js → dist/app.min.js

- 원본은 my/src/app.js (읽기 쉬운 소스, 배포되지 않음)
- 배포에는 dist/app.min.js 만 실린다 (index.html 이 이 파일을 부른다)
- 압축 도구: esbuild(있으면, 식별자 난독화까지) → 없으면 rjsmin(주석·공백 제거)

사용:
    python3 my/build.py            # 빌드
    ESBUILD=/path/to/esbuild python3 my/build.py
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC_DIR = HERE / "src"
OUT_DIR = HERE / "dist"
SOURCES = ["app.js"]          # 순서대로 합쳐진다


def find_esbuild():
    env = os.environ.get("ESBUILD")
    if env and Path(env).exists():
        return env
    for cand in (shutil.which("esbuild"), "/workspace/toolchain/bin/esbuild",
                 str(HERE.parent.parent / "toolchain" / "bin" / "esbuild")):
        if cand and Path(cand).exists():
            return cand
    return None


def bundle_source():
    parts = []
    for name in SOURCES:
        p = SRC_DIR / name
        if not p.exists():
            sys.exit(f"소스가 없습니다: {p}")
        parts.append(f"/* ===== src/{name} ===== */\n" + p.read_text(encoding="utf-8"))
    return "\n".join(parts)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    src = bundle_source()
    tmp = OUT_DIR / "_bundle.tmp.js"
    tmp.write_text(src, encoding="utf-8")
    out = OUT_DIR / "app.min.js"

    esbuild = find_esbuild()
    if esbuild:
        cmd = [esbuild, str(tmp), "--minify", "--target=es2018", "--charset=utf8",
               "--legal-comments=none", f"--outfile={out}"]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            tmp.unlink(missing_ok=True)
            sys.exit("esbuild 실패:\n" + (r.stderr or r.stdout))
        tool = f"esbuild ({esbuild})"
    else:
        try:
            import rjsmin
        except ImportError:
            tmp.unlink(missing_ok=True)
            sys.exit("esbuild도 rjsmin도 없습니다. `pip install rjsmin` 또는 esbuild 설치 후 다시 실행하세요.")
        out.write_text(rjsmin.jsmin(src), encoding="utf-8")
        tool = "rjsmin"

    tmp.unlink(missing_ok=True)
    print(f"빌드 완료 · {tool}")
    print(f"  원본 {len(src):,}자  →  배포 {len(out.read_text(encoding='utf-8')):,}자  ({out.relative_to(HERE.parent)})")


if __name__ == "__main__":
    main()
