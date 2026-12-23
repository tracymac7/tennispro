# 拍序 RallyLens

在浏览器中把一次网球击球做成 49 秒、720 × 1080 的中文复盘视频。用户选择一段本地训练视频，系统自动寻找一拍，判断动作类型与持拍手，支持正手、双手反拍、单手反拍、切削（正手侧和反手侧）和发球，生成单拍评分、动作亮点、下一球建议、标注截图和个人慢放。支持网页播放、分段跳转、下载和可用设备上的系统分享。

## 骨架发力示范

首页可直接查看五类动作示范并换手，预览不会指定上传时的击球类型。报告按击球类型、持拍手和分项切换骨架教学慢放，可暂停、拖动、半速播放、切换俯视和定格三个动作阶段。髋肩分项用橙色肩线和蓝色髋线同步展示转体。新生成的视频在 00:35–00:43 插入优先练习环节，旧成片保留原有章节。使用本地三维教学模型和关节约束展示每类击球的一种发力节奏，示范不参与评分，也无法还原个人的实际受力。

## 支付宝单条解锁

详见 [一人付开通、部署和测试](PAYMENTS.md)。未开通前所有功能免费，演示始终免费。线上使用 Worker 和 D1，原片、关节和合成画面都留在浏览器。

## 本地运行

克隆后在项目根目录执行以下命令。无需下载 npm 依赖或配置密钥，静态资源、模型和 WebAssembly 运行时均已包含。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

打开 [本地网站](http://127.0.0.1:8080/)，点击“试用示例”，自动生成示例成片和报告。使用最新版 Chrome、Edge 或 Safari。上面的静态预览不会发起真实支付。生产环境使用 npm ci 和 npm run build，部署包括 Worker 在内的完整产物。服务器需支持 .mjs 的 JavaScript MIME 类型、.wasm 的 application/wasm 类型和媒体文件的分段读取。直接双击 HTML 打开会影响模型加载。

## 操作与限制

- 上传 1.7 至 120 秒、500 MB 以内的 MP4、WebM 或 MOV。具体可用编码取决于浏览器。推荐光线充足、全身可见、固定机位、5 至 15 秒的 H.264 MP4。
- 上传后以 7 秒为一段，按 10 Hz 提取腕部相对躯干的运动，段间保留上下文。依次复核候选，首次通过即开始生成。如果整段都无法确认击球类型或测量证据不足，直接提示重新上传。没有手动选帧步骤。
- 在候选前后各 0.4 秒以 30 Hz 比较左右手轨迹、手臂伸展、双手距离、肩髋方向和随挥，估计触球时刻。评分高低不参与选拍。片段还要通过连续挥拍、球拍或场地线检查，且能评估至少两项。时间点为估计值，未做球拍与网球的精确碰撞检测。
- 本机检测器检查球员附近的网球拍。拍子模糊或运行环境不支持时，使用多帧场地线和挥拍交叉检查。近景竖屏也接受至少三帧在脚边绿色或蓝色场地上出现的长白线，并在报告说明。景深、背景线条、遮挡及相似的球拍运动会影响结果。相似挥拍仍可能被误判，建议使用单人单项练习视频。发球请拍全抛球臂和头顶的球拍。
- 切削根据高位准备、下降和延伸推测。能连续检测到球拍时会检查拍框运动方向。单反和切削仍可能混淆，无法确定旋转、拍面角度或抛球落点。高压、截击等未单独评分。
- MediaPipe 在最多两名候选球员中优先跟踪前景大目标，备用 MoveNet 识别单人。遮挡、快速移动、远景、镜像画面、来球高度和拍摄方向都会影响估计。
- 按 30 Hz 在估计触球时刻附近采样 49 格。片头缺失的格子不进入计算。低帧率可能有重复帧。

## 评分与复盘

每次计算一拍，文件名、球员身份、付费状态都不参与评分。分数基于可见关节的阶段变化，是启发式训练反馈，未经有教练标注的大样本校准，不能用于认定球员等级。光线、投影、视角、选帧、模型和来球会影响结果，建议固定机位对照自己的多次练习。

| 击球 | 第一项 | 第二项 | 第三项 | 第四项 |
| --- | --- | --- | --- | --- |
| 正手 | 屈膝与伸展 25% | 髋肩衔接 35% | 挥拍空间 20% | 随挥与平衡 20% |
| 双反 | 屈膝与伸展 20% | 转体带拍 30% | 双手协同 35% | 随挥回位 15% |
| 单反 | 屈膝与伸展 20% | 侧身展开 20% | 击球伸展 35% | 分臂平衡 25% |
| 切削 | 重心控制 20% | 高位准备 25% | 切削延伸 35% | 随挥回位 20% |
| 发球 | 屈膝蹬伸 25% | 抛球臂配合 25% | 高点击球 30% | 落地回位 20% |

以正手为例，分项测量方法如下。

- 屈膝与伸展占 25%。比较两腿连续可见的屈伸，取有明显蹬伸配合的一侧，结合前挥阶段的伸展占比。
- 髋肩衔接占 35%。用模型估计的双肩、双髋方向变化及前挥前后的分布，评估转体配合。无深度时退回二维肩髋投影，证据太少时放弃本项。无法测出实际力矩、发力大小或精确的三维旋转顺序。
- 挥拍空间占 20%。参考肘角和相对躯干长度的肩腕间距，结合邻帧稳定性，允许自然屈肘。
- 随挥与平衡占 20%。检查躯干相对移动支撑范围的变化、侧倾和可见的非持拍手。跑动救球与定点击球应分别理解。
- 不清晰的环节不计分，按有效权重折算，少于两项不给总分。将估计触球时刻各平移一格复测，只有可见项目一致才展示敏感范围。分数段用于提示练习优先级。网页和成片复用同一结果。
- 桌面左侧是完整视频、分段和导出，右侧是个人报告。分项按钮切换对应关键帧、练习和自查，截图支持放大和隐藏标记。历史记录保留原片和旧提示，不能追溯生成新版分数。

## 隐私和运维

应用从同一站点加载模型和静态文件。原视频通过本地对象 URL 解码，不上传。页面不向后端发送图像、关节或成片，购买时后台保存订单、购买身份及核销记录。视频分析无需调用 Codex 或第三方模型服务。静态主机仍可能记录常规文件访问。个人下载视频包含用户画面、分析标注和教学骨架，发布前需确认出镜人同意并保留素材署名。

## 结构与验证

- `web/app.js` 管理文件、采样、进度、取消和下载。
- `web/auto.js` 和 `web/recognition.js` 负责按段扫描、候选排序、双手轨迹分析和失败重试。
- `web/strokes.js` 和 `web/coaching.js` 定义分项、权重、测量方法与建议。教学动作由 `web/training.js`、`web/skeleton.js` 和 `web/lesson.js` 提供。
- `web/analysis.js` 聚合像素坐标、跟踪、关节角及规则提示。
- `web/screening.js` 负责球拍、场地线、人体与挥拍证据筛查。
- `web/evidence.js` 处理原片截图、关节标注及关键帧定位。
- `web/players.js` 为旧版存档，和历史对照素材一并从发布构建排除。`web/report.js` 呈现本次诊断、训练和逐项分析，兼容之前暂存的报告。
- `web/cpu.js` 在 WebGL 不可用时使用 TensorFlow.js 和 MoveNet。
- `web/movie.js` 绘制个人慢放、评分和文字，编码成片。
- `web/engine/` 存放自托管依赖，`web/assets/` 存放网站封面与可复用的实拍。
- Node.js 22.13 或以上运行 `node --test tests/*.test.js`。静态资源校验可执行 `sha256sum --check checksums.sha256`。
- 手动验收可用首页示例，确认播放器可跳到 5、12.5、20、27.5、35 秒，下载文件可以独立播放。另用自己的五类动作素材测试候选定位、自动左右手识别、失败重传及取消操作。

## 来源

- [EfficientDet Lite0 int8](https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite)，使用 [MediaPipe Object Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector)，模型文件本地托管，SHA-256 见 checksums.sha256。
- [Blaž Rola NCAAs 2013](https://commons.wikimedia.org/wiki/File:Bla%C5%BE_Rola_NCAAs_2013.webm)，ZooTennis.com，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。选取原片第 396 至 444 帧（从 0 开始），裁切、制作 WebP 图集，慢放、添加标注，并按需水平镜像。
- [Maria Sharapova on Amelia Island](https://commons.wikimedia.org/wiki/File:Maria_Sharapova_on_Amelia_Island.ogv)，javajoba (Jack Kennard)，[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)。裁切、截取、静音和转码为示例输入。参照图集采用该示例第 44 至 92 帧（从 0 开始），第 71 帧对齐触球，裁切标注并按需镜像。运动员及作者均未代言本项目。
- 首页封面由 AI 生成，仅作界面示意。历史素材来源保留用于旧版署名。
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.22-rc.20250304 与 [Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) float16 v1。
- [TensorFlow.js](https://github.com/tensorflow/tfjs) 和 WASM 后端 4.22.0，[MoveNet Lightning](https://www.kaggle.com/models/google/movenet/TfJs/singlepose-lightning/4) v4。Apache 协议文本见 [APACHE-LICENSE.txt](web/engine/APACHE-LICENSE.txt)。
- [mp4-muxer](https://www.npmjs.com/package/mp4-muxer) 5.2.2，[MIT 协议](web/engine/MP4-LICENSE.txt)。

分类开发时用 [THETIS](https://github.com/THETIS-dataset/dataset) 的 45 段室内样片做了小规模离线复测。提取 30 Hz MediaPipe 骨架，每三帧取一帧用于粗筛，姿态轨迹复核时假定已通过网球场景检查。38 段支持的动作中 29 段类型相符、8 段未判定、1 段反手切削判为单反。另 7 段高压未判定。测试含调参用样片，未评价持拍手、击球时刻或分数准确性，不能据此推断实际用户视频的成功率。样片不随应用分发。
