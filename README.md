# MotionShelf · 动效模板库

[打开网页](https://asddf09hyy-oss.github.io/motion-shelf/) · [查看横向多窗分屏](https://asddf09hyy-oss.github.io/motion-shelf/#template/horizontal-multi-window)

用来收集、检索和预览视频剪辑手法。当前收录的《横向多窗分屏》提供 1080p 网页预览和 4K 原片下载。库中的视频是动效参考片，项目不包含剪映、Premiere 或 After Effects 的可编辑工程。

## 浏览模板

- 按分类、名称、说明、文件名或标签搜索。按 `/` 聚焦搜索框。
- 在网格和列表之间切换。网格模式下，鼠标悬停可静音预览，点击查看详情。
- 在播放器内按空格播放或暂停，按左右方向键逐帧查看。按住 Shift 再按方向键可前后移动一秒。M 切换静音，F 切换全屏。未知帧率的文件按 1/30 秒步进。
- “复制链接”会得到单个公开模板的分享地址。“我的收藏”保存在当前浏览器。

## 发布模板

本仓库及网页均公开。只上传你希望公开且可分享的视频。原片、音轨和文件名可以被访客下载，请提前检查。

### 在 Mac 上发布 4K、HEVC 或 MOV

1. 在项目目录双击 **发布模板.command**，选择视频。运行环境需有 Python 3、Git、FFmpeg、ffprobe 和已登录的 GitHub CLI，账号需有本仓库写入权限。
2. 核对名称和分类，填写可选的说明与标签。最后点击“确认公开”。
3. 工具会制作封面和 H.264 预览，保留原片，在独立临时目录提交至远端 main。GitHub Pages 更新后刷新网页即可。原片和预览各限 99 MB。若遇到其他人同时更新导致推送失败，请重新运行。
4. 工具在远端最新版本上添加素材，保留本地工作目录的现状。手动修改仓库前可先运行 `git pull --ff-only` 同步。

### 通过浏览器发布

打开 **添加模板 → 公开上传**，或直接进入 [GitHub 视频上传目录](https://github.com/asddf09hyy-oss/motion-shelf/upload/main/docs/uploads)。上传浏览器能直接播放的小视频（推荐 H.264 MP4），提交到 main。网页会自动收录。此方式直接播放原文件，不生成另外的转码版。

文件名建议写成 `分类_名称_说明.mp4`，例如 `转场_圆形展开_从中心向外过渡.mp4`。也可只写名称。不重复使用已有文件名。

### 只在个人浏览器内添加

将视频拖入网页，或点击 **添加模板 → 本机添加**。保存后可编辑、删除、查找或收藏。视频存储在当前浏览器的 IndexedDB 中，其他人无法从公开网页看到。清除网站数据、离开无痕窗口或浏览器释放空间都可能导致本机数据丢失，请保留原片。

## 维护网站

网站由 GitHub Pages 从 main 分支的 `docs/` 发布。页面采用原生 JavaScript、CSS 和 Canvas。预处理素材由 `docs/library.json` 索引。Jekyll 通过 `docs/uploads.json` 在构建时生成直接上传的视频列表。无需在网页里配置凭证。

在项目根目录运行 `npx http-server docs -c-1` 可预览网页和主索引。直接上传目录的索引需要 Jekyll 构建。只在本地测试转码时使用 `python3 scripts/publish.py "视频路径" --prepare "新的输出目录"`。

图标取自 [Lucide](docs/assets/Lucide-LICENSE.txt)，拉丁字体使用 [Manrope](docs/assets/Manrope-LICENSE.txt)。原始视频的权利归相应权利人所有。
