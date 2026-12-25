"""Transcribe an audio or video file locally with faster-whisper.

Usage: python transcribe.py <media> [output.txt] [--language pt] [--model large-v3] [--force]
Writes one "[mm:ss] text" line per segment. Uses the GPU, or the CPU if the GPU fails.
"""

import argparse
import glob
import os
import sys
import time
from pathlib import Path


def add_cuda_libraries():
    """On Windows, make the CUDA libraries installed with pip visible to ctranslate2."""
    if sys.platform != "win32":
        return
    packages = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia"
    for folder in glob.glob(str(packages / "*" / "bin")):
        os.add_dll_directory(folder)
        os.environ["PATH"] = folder + os.pathsep + os.environ["PATH"]


def transcribe(args, output, device, compute_type):
    from faster_whisper import WhisperModel

    model = WhisperModel(args.model, device=device, compute_type=compute_type)
    segments, info = model.transcribe(
        str(args.media), language=args.language, vad_filter=True, beam_size=5
    )
    print(f"device {device} | language {info.language} | duration {info.duration:.0f}s", flush=True)
    with open(output, "w", encoding="utf-8") as file:
        for segment in segments:
            minutes, seconds = divmod(int(segment.start), 60)
            file.write(f"[{minutes:02d}:{seconds:02d}] {segment.text.strip()}\n")
            file.flush()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("media", type=Path)
    parser.add_argument("output", type=Path, nargs="?", help="default: the media path with .txt")
    parser.add_argument("--language", help="code such as pt or en; detected when omitted")
    parser.add_argument("--model", default="large-v3")
    parser.add_argument("--force", action="store_true", help="replace the output if it exists")
    args = parser.parse_args()

    output = args.output or args.media.with_suffix(".txt")
    if not args.media.is_file():
        parser.error(f"file not found: {args.media}")
    if output.exists() and not args.force:
        parser.error(f"output already exists: {output} (use --force to replace it)")

    start = time.time()
    add_cuda_libraries()
    try:
        transcribe(args, output, "cuda", "int8_float16")
    except Exception as error:
        print(f"GPU failed, using the CPU: {error}", flush=True)
        transcribe(args, output, "cpu", "int8")
    print(f"done in {time.time() - start:.0f}s: {output}", flush=True)


if __name__ == "__main__":
    main()
