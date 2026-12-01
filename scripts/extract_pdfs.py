#!/usr/bin/env python3
"""
강의 PDF → 읽기 좋은 텍스트. 슬라이드 애니메이션 때문에 같은 줄이 반복되는 걸 줄인다.

  python3 -I scripts/extract_pdfs.py ref/ /tmp/out    # ref/*.pdf → /tmp/out/<이름>.txt
필요: poppler 의 pdftotext (brew install poppler)
그림으로만 된 슬라이드는 텍스트가 비므로 pdftoppm -r 40 -png -f N -l N 으로 그 페이지를 이미지로 확인한다.
"""
import collections, pathlib, re, subprocess, sys

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for pdf in sorted(src.glob("*.pdf")):
    raw = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True).stdout
    lines, recent = [], collections.deque(maxlen=60)
    for l in raw.splitlines():
        l = re.sub(r"\s+", " ", l).strip()
        if not l or re.fullmatch(r"\d{1,3}", l) or l in recent:
            continue
        recent.append(l)
        lines.append(l)
    (out / f"{pdf.stem}.txt").write_text("\n".join(lines))
    print(f"{len(lines):5d} lines  {pdf.name}")
