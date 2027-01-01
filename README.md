# MeowCursor 🐾

<p align="center"><b>简体中文</b> · <a href="README_EN.md">English</a></p>

桌面宠物，一个程序里有两种：一种**跟着鼠标指针跑**，也可以直接代替箭头；一种**住在 Dock 上**（Windows 上是任务栏），自己散步、打盹、玩图标。Windows 和 macOS 都能用，免费、开源、不联网。

<p align="center"><img src="docs/dock.webp" alt="雪纳瑞、噬空猫、毛绒橘猫和柯基住在 Dock 上，狐狸站在窗口上，黑猫跟着指针" width="860" /></p>
<p align="center"><sub>桌面是画出来的示意图，宠物和它们的东西是程序里的真实画面。</sub></p>

## 跟着指针的宠物

- **跟着走**：你动它追，停下来它就坐下、伸懒腰，久了睡着。
- **有反应**：点击时伸爪拍一下，拖东西时被拎起来，滚轮让它打滚，快速晃鼠标它会头晕。22 只软陶宠物还各有一套专属互动，比如柴犬用飞机耳扑指针、青蛙伸舌头粘它。
- **代替箭头**：换成宠物的专属道具、猫爪印或小圆点；也可以保留系统箭头，让宠物跟在旁边。
- **不碍事**：打字时变淡，玩游戏、看视频、放映时自动让开，默认不出现在截屏和录屏里。

`Alt + Shift + C` 开关指针宠物。

## 住在 Dock 和任务栏上的宠物

- **最多 5 只**，在 Dock 或任务栏的上沿散步、打盹，拍一拍图标、闻一闻、从上面跳过去。
- **能上手**：指针在它身上来回动就是抚摸，按住能拎起来，甩出去会翻个跟头再落地。
- **爬窗口**：自己会爬到附近的窗口上沿，窗口移动它跟着走，窗口关了就掉下来。也可以把它放上去。
- **互相来往**：碰鼻子、舔毛、追着跑、吵架、一起散步，困了挨着睡。也可以叫它们“开大会”：轮流跳、合唱、排队走，或者打成一团。
- **逗它玩**：逗猫棒、毛线球、弹力球、网球、红点、上发条的老鼠、猫薄荷、零食。白天有时飞来一只蝴蝶，会停在谁的头上。
- **家当**：食盆到点自动添粮，小床到点上床。都能拖着换地方。
- **听声音**：电脑放音乐时坐着跟着摇，突然“叮”一声会竖起耳朵。
- **应景**：冬天下雪、春天飘花瓣、夏夜有萤火虫、秋天落叶，新年放烟花；节气和节日当天会说一声。
- **提醒**（默认关）：喝水、起身、看远处，或者自己写一条，只算你坐在电脑前的时间。夜里到点了你还在，它会催你睡觉。
- **喂文件**（默认关）：文件拖到它身上松手，它就替你丢进回收站或废纸篓，能还原。系统文件夹、整个桌面这类重要的东西它不吃。

右键点宠物有菜单。`Alt + Shift + H` 把所有宠物藏起来，再按一次回来。两种宠物各有开关，可以只用一种。

## 36 只宠物，4 种画风

哪一只都可以跟着指针，也都可以住在 Dock 上。

<p align="center"><img src="docs/pets.webp" alt="36 只宠物：软陶 22 只、3D 毛绒 6 只、Dotkin 7 只、雪纳瑞 1 只" width="860" /></p>

软陶宠物另外还有 32 套配色（[看图](docs/preview-variants.png)），也能导入自己的图片或 `.catcursor` 文件。

<p align="center">
  <img src="docs/settings-pets.webp" alt="设置：选宠物" width="425" />
  <img src="docs/settings-dock.webp" alt="设置：任务栏宠物" width="425" />
</p>

## 下载

打开 [Actions](https://github.com/jbqvibecoding/meow-cursor/actions/workflows/ci.yml)，点最上面一条打勾的记录，页面底部 Artifacts 里按系统挑一个。**下载要先登录 GitHub**，文件保留 90 天。

| 系统 | 文件 | 说明 |
| --- | --- | --- |
| Windows 10 / 11 | `…-Windows-Setup.exe` | 推荐。双击就装好，不用管理员权限 |
| | `…-Windows-Portable.exe` | 不安装，直接运行；每次启动要先解压，约 10 秒 |
| macOS 13 以上 | `…-macOS-arm64.dmg` | Apple 芯片（M1 及以后） |
| | `…-macOS-x64.dmg` | Intel 芯片 |
| Linux | `…-Linux-x86_64.AppImage` | 只有指针宠物，没有 Dock 宠物 |

**第一次打开会被系统拦下来**，因为没有买开发者证书：

- **Mac**：弹窗里点“完成”，再到“系统设置 → 隐私与安全性”，拉到下面点“仍要打开”。
- **Windows**：点“更多信息 → 仍要运行”。

## 权限和隐私

- **不联网**：没有账号、没有统计、没有自动更新。每次改动都会自动检查它有没有发起网络请求。
- **Mac 不需要任何权限**就能用。只有一项可选：允许“辅助功能”后，宠物能精确踩在每个图标上；不允许时，图标位置是估算的。
- **打字**：只用到“按了一下键”这件事。除了音量键，不看、不记是哪个键。
- **音乐**：只看有没有声音在放，不录音，也不知道放的是什么。

Windows 上万一指针没恢复，双击 [`restore-cursor.bat`](restore-cursor.bat)。

## 从源码运行

需要 Node.js 22.12 以上。Mac 另外要 `xcode-select --install`；Linux 要 `sudo apt install build-essential libx11-dev libxi-dev libxfixes-dev`。

```bash
git clone https://github.com/jbqvibecoding/meow-cursor.git
cd meow-cursor
npm install
npm run build:hook   # 编译这个系统的小助手（鼠标、窗口、Dock）
npm start
```

打包：`npm run build:win`、`npm run build:mac` 或 `npm run build:linux`，结果在 `dist/`。测试：`npm test`。

## 代码来自哪里

| 部分 | 来源 | 许可证 |
| --- | --- | --- |
| 程序本体、22 只软陶宠物、音效 | [Lergo55/meow-cursor](https://github.com/Lergo55/meow-cursor) | MIT |
| 雪纳瑞、球的物理、3 段狗叫 | [awu5425/pet-cursor-win](https://github.com/awu5425/pet-cursor-win) | MIT |
| 6 只毛绒宠物 | [erikpuw/puwpet](https://github.com/erikpuw/puwpet) | MIT |
| 7 只 Dotkin 宠物 | [Abinanthan-CG/dotkin](https://github.com/Abinanthan-CG/dotkin) | 可以免费用、改、分享，**禁止出售** |

这个 fork 加的是 Dock 和任务栏上的生活、四种画风的统一接口，以及两个系统上的桌面识别，同样是 [MIT](LICENSE)。

因为带着 Dotkin 的宠物，默认的安装包**不能拿去卖**。要一个没有这条限制的版本，打包时加上 `PACKS=mit`，会少这 7 只，其余 29 只照常。完整的版权说明在 [NOTICE.txt](NOTICE.txt)。

MeowCursor 与 Cat Cursor、DockCat、Boopden、PRRRT 没有关系，也没有用它们的代码、图片或声音。
