# 拍序 RallyLens · Codex 复盘实验版

本分支从 `main` 的 `6a5cb9a` 切出。[公开网站](https://rallylens-tennis.flourishinglatch16.chatgpt.site) 使用原来的浏览器版，访客无需登录。它与本分支各自运行。

| 入口 | 分析方式 | 视频与数据 | 成片 |
| --- | --- | --- | --- |
| 直接托管 `dist/`，或服务端页面默认选项 | 浏览器中的姿态模型和规则 | 全程留在当前设备 | 41 秒，MP4 或 WebM |
| 运行 `python -m coach`，勾选“Codex 深度复盘”并确认 | FFmpeg、MediaPipe、Codex CLI、Pillow | 原片发到本服务，12 组裁剪对照画面及二维测量数据由 Codex 处理 | 50 秒，静音 H.264 MP4 |

## 试运行服务端版本

推荐 Python 3.12、支持 libx264 的 FFmpeg（包括 ffprobe）、Noto Sans CJK 和支持图片及结构化输出的 [Codex CLI](https://developers.openai.com/codex/noninteractive/)。Linux 可安装 ffmpeg 和 fonts-noto-cjk。也可通过 RALLY_FONT、RALLY_FONT_BOLD 指定中文字库文件，集合字体可另设 RALLY_FONT_INDEX。macOS 会尝试系统苹方。

```sh
git clone --branch experiment/codex-video-coach https://github.com/tracymac7/tennispro.git
cd tennispro
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r coach/requirements.txt
codex login status
python -m coach.doctor
python -m coach
```

若尚未登录，在运行服务的机器上使用 `codex login`。运行目录需要允许 CLI 正常初始化。诊断命令不提交模型任务。不要把令牌、登录文件、视频或私人复盘文案加入 Git。

打开 [本地网页](http://127.0.0.1:8080/)，先点“试用示例”。也可选择自己的正手视频，服务端上限为 100 MB 和两分钟。确认触球时间与持拍手，勾选“Codex 深度复盘”，阅读发送范围并确认。任务成功后可在页面播放、分段回看和保存。只启动普通静态服务器时，页面不会展示服务端入口。

## 处理流程

1. 浏览器保留候选选帧和点击选人。显式选择服务端模式后，页面发送原片和选帧参数。示例直接使用服务端内置素材。
2. FFprobe 检查时长、尺寸、编码。FFmpeg 从触球前 0.9 秒开始以 30 Hz 取得 49 帧。MediaPipe 在触球帧选中目标后向前、向后关联姿态。识别失败时停止。
3. 从 12 个采样时刻取真实画面，与裁切后的罗拉示范配对，拼为三张对照图。计算中位数滤波后的膝、肘投影角，肩髋水平间距、肩腕距离和回位偏移。测量缺失用 null 表示，不能报告三维转角、真实力量或力矩。
4. 以参数数组启动只读、临时的 `codex exec`。通过图片参数传入对照图，标准输入传入固定提示和二维数据。只接收 JSON 分镜，检查字段、文案长度和优先项。模型不能自定义编码命令。校验失败时提示重试，用户也可以自行改选本机分析。
5. 服务端渲染分屏、标注与建议，使用 FFmpeg 编码 720 × 1080、24 fps 的视频。第 5、14、23、32 秒分别进入屈膝、髋肩、触球和回位，第 41 秒开始本次重点训练。

## 数据和运行边界

- 实验服务默认绑定 127.0.0.1，单进程，最多一项处理中和一项排队中。默认滚动一小时允许六次提交，可设置 RALLY_HOURLY_LIMIT。计数器在进程重启后重置。RALLY_HOST 可添加一个受信任的主机名。
- 网页通过同源请求提交，凭随机任务令牌读取结果。令牌放在请求头中。完成后删除源文件和帧，浏览器取回成片后请求清除任务，未领取的成片保留约十分钟。取消对正在执行的步骤不是即时的，已开始的模型请求可能计入额度。临时目录清理不涵盖模型提供方的数据处理或进程异常终止的情况。
- 当前服务适合单机试验。同源校验和进程内限额不能提供公网费用保障。若要给不受信任的访客开放模型调用，请先配置独立的服务凭据、硬预算、反滥用措施和隔离的执行环境，并确认账户适用条件。不要对公网直接暴露个人 CLI 登录环境。
- GitHub 仓库只包含通用代码、开源组件和带署名的示范素材，用户文件及任务数据不会放进静态目录。

## 验证与批处理

```sh
node --test tests/*.test.js
python -m unittest discover -s tests -p 'test_*.py' -v
RALLY_E2E=1 python -m unittest discover -s tests -p 'test_*.py' -k test_full_pipeline_offline -v
```

离线集成测试用固定测试文案走真实解码、姿态识别、合成和下载，不使用 Codex。下面两条命令各自会尝试一次真实模型调用，可能消耗额度。

```sh
RALLY_LIVE_CODEX=1 python -m unittest discover -s tests -p 'test_*.py' -k test_full_pipeline_codex -v
python -m coach.batch dist/assets/demo.mp4 /tmp/rallylens-demo.mp4 --contact 2.302 --demo
```

批处理还支持 `--hand left` 及 `--tap 0.65 0.50` 归一化坐标。若操作人员另有经过核对的分镜，`--reviewed-plan` 可以接收符合 `coach/director.py` 中 SCHEMA 的本地 JSON。此模式跳过模型并在成片上标记“审阅样片”，仅命令行支持。HTTP 接口不允许上传分镜或代码。

**验证记录** 真实片段的抽帧、姿态识别、审阅文案合成、接口下载和清理均已通过。当前开发环境的 Codex 运行目录为只读，真实 CLI 集成测试在初始化时报错。需要在有可写运行目录和有效登录的主机上复测。

---

## 原版浏览器功能

在浏览器中把一次网球正手做成 41 秒、720 × 1080 的中文复盘视频。用户选择一段本地训练视频，确认触球时刻和持拍手，再生成分屏慢放、关键帧标记、动作提示和练习建议。支持网页播放、分段跳转、下载和可用设备上的系统分享。

## 本地运行

克隆后在项目根目录执行以下命令。无需下载 npm 依赖或配置密钥，静态资源、模型和 WebAssembly 运行时均已包含。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

打开 [本地网站](http://127.0.0.1:8080/)，点击“试用示例”，确认击球后选择“生成分析视频”。使用最新版 Chrome、Edge 或 Safari。生产环境将整个 `dist/` 目录发布到 HTTPS 静态主机，保留目录结构。服务器需支持 .mjs 的 JavaScript MIME 类型、.wasm 的 application/wasm 类型和媒体文件的分段读取。直接双击 HTML 打开会影响模型加载。

## 操作与限制

- 上传 1.7 至 120 秒、500 MB 以内的 MP4、WebM 或 MOV。具体可用编码取决于浏览器。推荐光线充足、全身可见、固定机位、5 至 15 秒的 H.264 MP4。
- 前 12 秒按约 10 Hz 采样，依据手腕相对躯干的位移和两手间距选出最多三处候选。也可拖动到整段视频中的任意正手。保留击球前 0.9 秒及击球后 0.74 秒。候选没有球拍碰球检测，需要人眼确认，误选反手或发球会使结论失效。
- 可点击躯干指定一人。MediaPipe 跟踪最多两人，备用 MoveNet 只识别一人，点击用于调整裁剪。遮挡、快速移动、远景、镜像画面、来球高度和拍摄方向都会影响估计。
- 以确认时刻为零点，在前后按 1/30 秒间隔取 49 个画面。低帧率片源可能出现重复帧。参照选用左手球员 Blaž Rola，用户持右手拍时镜像参照片段。两人按相对时间对照，节奏可以不同。
- 选择蓄力时投影角度更小且可见的膝盖，比较两次投影膝角。髋肩段查看肩、髋水平投影间距的变化。肘角与肩腕距离用于提示触球是否偏挤。随挥通过身体中心和两踝中点的水平间距提示回位。代码中的阈值为经验提示，无法通过单机位测出地面反作用力、关节扭矩或准确的三维发力顺序。职业球员示范用于观察，不代表唯一技术标准。
- 只生成静音字幕短片。优先尝试 WebCodecs 与 H.264 MP4，浏览器不支持时由 MediaRecorder 实时录制为 MP4 或 WebM。生成期间保持前台。离开、重载或重新选帧前请下载成片。

## 隐私和运维

应用从同一站点加载模型和静态文件。原视频通过本地对象 URL 解码，不上传。页面不向后端发送图像、关节或成片，没有用户数据库、分析埋点或模型服务密钥。运行时不需要调用 Codex 或 API。静态主机仍可能记录常规文件访问。下载视频含用户画面和公开示范画面，发布前需确认出镜人同意并保留素材署名。

## 结构与验证

- `dist/app.js` 管理文件、识别、选帧、进度、取消和下载。
- `dist/analysis.js` 聚合像素坐标、跟踪、关节角及规则提示。
- `dist/cpu.js` 在 WebGL 不可用时使用 TensorFlow.js 和 MoveNet。
- `dist/movie.js` 绘制分屏和文字，编码成片。
- `dist/engine/` 存放自托管依赖，`dist/assets/` 存放网站封面与可复用的实拍。
- Node.js 20 或以上运行 `node --test tests/*.test.js`。静态资源校验可执行 `sha256sum --check checksums.sha256`。
- 手动验收可用首页示例，确认播放器可跳到 5、12.5、20、27.5 秒，下载文件可以独立播放。另用自己的正手素材测试候选定位、前后微调、持拍手选择和重新生成。

## 来源

- [Blaž Rola NCAAs 2013](https://commons.wikimedia.org/wiki/File:Bla%C5%BE_Rola_NCAAs_2013.webm)，ZooTennis.com，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。选取原片第 396 至 444 帧（从 0 开始），裁切、制作 WebP 图集，慢放、添加标注，并按需水平镜像。
- [Maria Sharapova on Amelia Island](https://commons.wikimedia.org/wiki/File:Maria_Sharapova_on_Amelia_Island.ogv)，javajoba (Jack Kennard)，[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)。裁切、截取、静音和转码为示例输入。运动员及作者均未代言本项目。
- 首页封面由 AI 生成，仅作界面示意。运动分析的职业参照使用上述实拍。
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.22-rc.20250304 与 [Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) float16 v1。
- [TensorFlow.js](https://github.com/tensorflow/tfjs) 和 WASM 后端 4.22.0，[MoveNet Lightning](https://www.kaggle.com/models/google/movenet/TfJs/singlepose-lightning/4) v4。Apache 协议文本见 [APACHE-LICENSE.txt](dist/engine/APACHE-LICENSE.txt)。
- [mp4-muxer](https://www.npmjs.com/package/mp4-muxer) 5.2.2，[MIT 协议](dist/engine/MP4-LICENSE.txt)。
