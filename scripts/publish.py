"""Add one video to MotionShelf. No server or saved GitHub secrets required."""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from fractions import Fraction
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

REPO = "asddf09hyy-oss/motion-shelf"
SITE = "https://asddf09hyy-oss.github.io/motion-shelf/"
LIMIT = 99 * 1024**2


def run(*args, cwd=None):
    return subprocess.run(args, cwd=cwd, text=True, check=True,
                          stdout=subprocess.PIPE).stdout.rstrip("\n")


def git(folder, *args):
    return run("git", "-c", "credential.helper=", "-c",
               "credential.helper=!gh auth git-credential", *args, cwd=folder)


def ask(script, *values):
    # User data only goes through argv, never into AppleScript source code.
    try:
        return run("osascript", "-e", "on run argv\n" + script + "\nend run", *values)
    except subprocess.CalledProcessError:
        sys.exit("已取消。")


def field(prompt, default):
    return ask('return text returned of (display dialog (item 1 of argv) '
               'default answer (item 2 of argv) with title "MotionShelf" '
               'buttons {"取消", "下一步"} default button 2 cancel button 1)',
               prompt, default).strip()


def defaults(source):
    folder = re.sub(r"^\d+[ _-]+", "", source.parent.name)
    if folder not in {"字幕", "花字", "转场", "素材罗列", "分屏画中画",
                      "拼贴动画", "数据与关系图", "引文与高亮", "地图动效", "画面质感"}:
        folder = "未分类"
    parts = [s.strip() for s in re.sub(r"^\d+[ _-]+", "", source.stem).split("_") if s.strip()]
    if len(parts) >= 3:
        folder = parts.pop(0)
    return folder, parts[0] if parts else "未命名", " ".join(parts[1:])


def inspect(source):
    data = json.loads(run("ffprobe", "-v", "error", "-select_streams", "v:0",
                          "-show_entries", "stream=width,height,avg_frame_rate:stream_side_data=rotation:format=duration",
                          "-of", "json", source))
    if not data["streams"]:
        raise ValueError("文件中没有视频画面。")
    stream = data["streams"][0]
    w, h = stream["width"], stream["height"]
    if any(abs(s.get("rotation", 0)) % 180 == 90 for s in stream.get("side_data_list", [])):
        w, h = h, w
    rate = stream["avg_frame_rate"]
    return dict(width=w, height=h, fps=round(float(Fraction(rate)), 3) if rate != "0/0" else None,
                duration=float(data["format"]["duration"]), size=source.stat().st_size)


def prepare(source, docs, record):
    prefix = "media/" + record["id"] + "/"
    directory = docs / prefix
    directory.mkdir(parents=True, exist_ok=False)
    name = "original" + source.suffix.lower()
    shutil.copyfile(source, directory / name)
    print("正在制作封面和网页预览…", flush=True)
    command = ("ffmpeg", "-nostdin", "-v", "error", "-y")
    # Scale proportionally and keep even dimensions without enlarging small files.
    def fit(maximum):
        return ("scale=w='min(iw,%d)':h='min(ih,%d)':force_original_aspect_ratio=decrease:"
                "force_divisible_by=2:flags=lanczos,setsar=1" % (maximum, maximum))
    run(*command, "-ss", str(min(1.25, record["duration"] * 0.18)), "-i", source,
        "-map_metadata", "-1", "-vf", fit(1600), "-q:v", "2", "-frames:v", "1", directory / "cover.jpg")
    run(*command, "-i", source, "-map_metadata", "-1", "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", fit(1920) + ",format=yuv420p", "-c:v", "libx264", "-preset", "fast",
        "-crf", "20", "-g", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
        directory / "preview.mp4")
    if (directory / "preview.mp4").stat().st_size > LIMIT:
        raise ValueError("预览文件过大，请先剪短或压缩素材。")
    record.update(poster=prefix + "cover.jpg", original=prefix + name, preview=prefix + "preview.mp4")
    return prefix


def main():
    parser = argparse.ArgumentParser(description="选择视频，生成 H.264 预览并发布至 MotionShelf。")
    parser.add_argument("file", type=Path, nargs="?")
    parser.add_argument("--prepare", type=Path, help="只在指定的新目录生成文件，不联网、不发布")
    args = parser.parse_args()
    source = (args.file or Path(ask('return POSIX path of (choose file with prompt "选择要公开的动效视频")'))).resolve()
    if not source.is_file() or source.suffix.lower() not in (".mp4", ".mov", ".webm", ".m4v"):
        raise ValueError("请选择 MP4、MOV、WebM 或 M4V 视频。")
    if source.stat().st_size > LIMIT:
        raise ValueError("原片超过 99 MB，请先剪短或压缩后再发布。")
    metadata = inspect(source)
    category, title, description = defaults(source)
    tags = []
    if not args.prepare:
        run("gh", "auth", "status", "--hostname", "github.com")
        title = field("模板名称", title)
        category = field("分类（可自定义）", category)
        if not title or not category or category == "全部" or len(category) > 18:
            raise ValueError("请填写名称和 18 个字以内的分类。分类不能叫“全部”。")
        description = field("一句话说明（选填）", description)
        tags = re.findall(r"[^\s,，#]+", field("标签（选填，用空格或逗号隔开）", ""))
        ask('display dialog (item 1 of argv) with title "MotionShelf" '
            'buttons {"取消", "确认公开"} default button 2 cancel button 1',
            f"将把《{title}》发布到 {REPO} 的“{category}”分类。\n\n{source.name}\n原片、声音、文件名和预览都将公开，可被下载。")
    uid = "clip-" + hashlib.sha256(source.read_bytes()).hexdigest()[:16]
    record = dict(id=uid, title=title, category=category, description=description,
                  tags=tags, filename=source.name, date=datetime.now(timezone.utc).isoformat(), **metadata)
    def save(path, records):
        path.write_text(json.dumps([record] + records, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    if args.prepare:
        args.prepare.mkdir(parents=True, exist_ok=False)
        prepare(source, args.prepare, record)
        save(args.prepare / "library.json", [])
        print("已生成本地预览，未发布。")
        return

    # Build the commit from the current remote HEAD in an isolated checkout.
    # Never include unrelated working files, overwrite history, or force-push.
    with tempfile.TemporaryDirectory(prefix="motion-shelf-") as work:
        git(work, "clone", "--depth=1", "--filter=blob:none", "--no-checkout",
            "--branch", "main", "https://github.com/" + REPO + ".git", ".")
        git(work, "read-tree", "HEAD")
        docs = Path(work) / "docs"
        records = json.loads(git(work, "show", "HEAD:docs/library.json"))
        if any(i["id"] == uid or (i["filename"] == source.name and i["size"] == record["size"])
               for i in records):
            sys.exit("库中已有这条素材，没有重复发布。")
        prefix = prepare(source, docs, record)
        save(docs / "library.json", records)
        user = json.loads(run("gh", "api", "user", "--jq", "{login, id}"))
        author = user["login"]
        email = f"{user['id']}+{author}@users.noreply.github.com"
        git(work, "add", "--", "docs/library.json", "docs/" + prefix)
        git(work, "-c", "user.name="+author, "-c", "user.email="+email, "commit", "-m", "添加模板 · " + title)
        git(work, "push", "origin", "HEAD:main")
    print("已上传，等待 GitHub Pages 自动更新。\n" + SITE)
    ask('display dialog (item 1 of argv) with title "MotionShelf" buttons {"完成"} default button 1',
        "已公开上传《"+title+"》。网站更新后刷新即可查看。\n"+SITE)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(f"处理未完成，请检查文件、工具与网络。\n{exc}")
