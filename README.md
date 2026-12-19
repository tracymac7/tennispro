# 拍序 RallyLens

在浏览器中把一次网球正手做成 41 秒、720 × 1080 的中文复盘视频。用户选择一段本地训练视频，确认触球时刻和持拍手，从 9 位职业球员中选择对照，生成个人报告和对比短片。报告优先展示有可见证据的调整建议，可按四个发力环节切换原片截图、职业球员示范和练习方法。支持网页播放、分段跳转、下载和可用设备上的系统分享。

## 支付宝单条解锁

详见 [一人付开通、部署和测试](PAYMENTS.md)。未开通前所有功能免费，演示始终免费。线上使用 Worker 和 D1，原片、关节和合成画面都留在浏览器。

## 本地运行

克隆后在项目根目录执行以下命令。无需下载 npm 依赖或配置密钥，静态资源、模型和 WebAssembly 运行时均已包含。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

打开 [本地网站](http://127.0.0.1:8080/)，点击“试用示例”，确认击球后选择“生成报告和视频”。使用最新版 Chrome、Edge 或 Safari。上面的静态预览不会发起真实支付。生产环境使用 npm ci 和 npm run build，部署包括 Worker 在内的完整产物。服务器需支持 .mjs 的 JavaScript MIME 类型、.wasm 的 application/wasm 类型和媒体文件的分段读取。直接双击 HTML 打开会影响模型加载。

## 操作与限制

- 上传 1.7 至 120 秒、500 MB 以内的 MP4、WebM 或 MOV。具体可用编码取决于浏览器。推荐光线充足、全身可见、固定机位、5 至 15 秒的 H.264 MP4。
- 前 12 秒按约 10 Hz 采样，依据手腕相对躯干的位移和两手间距选出最多三处候选。也可拖动到整段视频中的任意正手。保留击球前 0.9 秒及击球后 0.74 秒。候选没有球拍碰球检测，需要人眼确认，误选反手或发球会使结论失效。
- 首次检查人物、腕部相对躯干的运动和网球场景。12 秒以内的短片证据不足时直接提示重拍。更长视频可手动选后半段。生成前统一复核所选球员在这 49 帧内的连续挥拍及球拍或场地线证据，通过后才进行报告和视频合成。
- 本机检测器检查球员附近的网球拍。拍子模糊或运行环境不支持时，使用多帧场地线和挥拍交叉检查，并在报告说明。景深、背景线条、遮挡及相似的球拍运动会影响结果。无法自动判定击球种类、球路或真实触球。
- 可点击躯干指定一人。MediaPipe 跟踪最多两人，备用 MoveNet 只识别一人，点击用于调整裁剪。遮挡、快速移动、远景、镜像画面、来球高度和拍摄方向都会影响估计。
- 以确认时刻为零点，在前后按 1/30 秒间隔取 49 个画面。低帧率片源可能出现重复帧。德约科维奇（默认）、阿尔卡拉斯、莎拉波娃和罗拉使用按触球附近画面对齐的实拍视频。持拍手不同会镜像参照。示例使用莎拉波娃的正手，选择她作对比时改用罗拉。
- 费德勒、纳达尔、辛纳、李娜和小威廉姆斯分别提供 4 张真实照片，对应屈膝、髋肩、击球空间和随挥或回位。照片来自不同瞬间，只用于姿势观察。报告可点图放大，导出时逐段使用静态画面。选人不会改变个人诊断或测量。来源与各项许可见 [实拍素材清单](web/credits.html)。
- 选择蓄力时投影角度更小且可见的膝盖，比较两次投影膝角。髋肩段查看肩、髋水平投影间距的变化。肘角与肩腕距离用于提示触球是否偏挤。随挥通过身体中心和两踝中点的水平间距提示回位。代码中的阈值为经验提示，无法通过单机位测出地面反作用力、关节扭矩或准确的三维发力顺序。职业球员示范用于观察，不代表唯一技术标准。
- 只生成静音字幕短片。优先尝试 WebCodecs 与 H.264 MP4，浏览器不支持时由 MediaRecorder 实时录制为 MP4 或 WebM。生成期间保持前台。离开、重载或重新选帧前请下载成片。

## 图解报告

- 每个环节呈现两张带时间的原片截图。可以点开放大、切换前后帧并隐藏标记。画线使用对应帧的关节坐标，时间为原片采样时间。在相邻三帧里优先选择能代表该环节读数的画面。关节缺失时不补画，单机位的投影只用作观察提示。
- 报告内的示范独立播放，仅循环当前环节。可切换 0.25 倍、0.5 倍和原速，也可拖动进度。完整的个人分析视频由用户点击播放，查看截图或示范不占用首次观看。
- 解锁时将截图和标注随本机记录一起暂存，原片不上传。旧版记录没有截图，仍能查看保存的分析视频和文字结论。

## 隐私和运维

应用从同一站点加载模型和静态文件。原视频通过本地对象 URL 解码，不上传。页面不向后端发送图像、关节或成片，购买时后台保存订单、购买身份及核销记录。视频分析无需调用 Codex 或第三方模型服务。静态主机仍可能记录常规文件访问。下载视频含用户画面和公开示范画面，发布前需确认出镜人同意并保留素材署名。

## 结构与验证

- `web/app.js` 管理文件、识别、选帧、进度、取消和下载。
- `web/analysis.js` 聚合像素坐标、跟踪、关节角及规则提示。
- `web/screening.js` 负责球拍、场地线、人体与挥拍证据筛查。
- `web/evidence.js` 处理原片截图、关节标注及示范区间。
- `web/players.js` 管理球员、实拍材料、关键帧标记与镜像方向。`web/report.js` 呈现本次诊断、训练和逐项分析，兼容之前暂存的报告。
- `web/cpu.js` 在 WebGL 不可用时使用 TensorFlow.js 和 MoveNet。
- `web/movie.js` 绘制分屏和文字，编码成片。
- `web/engine/` 存放自托管依赖，`web/assets/` 存放网站封面与可复用的实拍。
- Node.js 22.13 或以上运行 `node --test tests/*.test.js`。静态资源校验可执行 `sha256sum --check checksums.sha256`。
- 手动验收可用首页示例，确认播放器可跳到 5、12.5、20、27.5 秒，下载文件可以独立播放。另用自己的正手素材测试候选定位、前后微调、持拍手选择和重新生成。

## 来源

- [EfficientDet Lite0 int8](https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite)，使用 [MediaPipe Object Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector)，模型文件本地托管，SHA-256 见 checksums.sha256。
- [Blaž Rola NCAAs 2013](https://commons.wikimedia.org/wiki/File:Bla%C5%BE_Rola_NCAAs_2013.webm)，ZooTennis.com，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。选取原片第 396 至 444 帧（从 0 开始），裁切、制作 WebP 图集，慢放、添加标注，并按需水平镜像。
- [Maria Sharapova on Amelia Island](https://commons.wikimedia.org/wiki/File:Maria_Sharapova_on_Amelia_Island.ogv)，javajoba (Jack Kennard)，[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)。裁切、截取、静音和转码为示例输入。参照图集采用该示例第 44 至 92 帧（从 0 开始），第 71 帧对齐触球，裁切标注并按需镜像。运动员及作者均未代言本项目。
- 首页封面由 AI 生成，仅作界面示意。运动分析的职业参照使用上述实拍。
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.22-rc.20250304 与 [Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) float16 v1。
- [TensorFlow.js](https://github.com/tensorflow/tfjs) 和 WASM 后端 4.22.0，[MoveNet Lightning](https://www.kaggle.com/models/google/movenet/TfJs/singlepose-lightning/4) v4。Apache 协议文本见 [APACHE-LICENSE.txt](web/engine/APACHE-LICENSE.txt)。
- [mp4-muxer](https://www.npmjs.com/package/mp4-muxer) 5.2.2，[MIT 协议](web/engine/MP4-LICENSE.txt)。
