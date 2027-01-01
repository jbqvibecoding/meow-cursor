// Shared default settings, i18n strings, and action definitions

const DEFAULT_SETTINGS = {
  enabled: true,
  language: 'zh', // 'zh' | 'en'
  animalId: 'shorthair',
  customPets: [], // Array of imported .catcursor or image pet objects

  // Appearance
  presetId: null, // Active official 3D clay color variant ID (null = pet's default look)
  primaryColor: '#1e1d22',
  secondaryColor: '#34333d',
  shading: true,
  artStyle: 'clay', // Always 3D 软陶实拍 (22 pets × 54 official 3D clay looks)
  outlineEnabled: true,
  outlineWidth: 3.5,
  scale: 1.0, // 0.55 .. 1.8

  // Cursor marker
  pointerMode: 'themed', // 'themed' | 'paw' | 'dot' | 'own'
  pointerColor: '#16161a',
  pointerSize: 1.0, // 0.6 .. 1.8
  alwaysInFront: true,
  showEverywhere: false,
  showInScreenshots: false,
  hideInFullscreen: true, // games, films, presentations: the pet and its pointer go, the system's arrow comes back
  yieldWhenTyping: true, // it turns pale while you type, until the mouse moves

  // What dotkin's animals have on: names from the wardrobe in src/pets/dotkin.js, or null
  wears: { neck: null, head: null, face: null },

  // Individual actions (special = master switch for signature interactions)
  actions: {
    move: true,
    click: true,
    drag: true,
    scroll: true,
    shake: true,
    rest: true,
    volume: true,
    play: true,
    special: true
  },

  // Per-pet signature cursor interaction switches (see shared/interactions.js)
  specialActions: {
    shorthair: true,
    tabby: true,
    calico: true,
    siamese: true,
    corgi: true,
    shiba: true,
    dalmatian: true,
    jumping_spider: true,
    tarantula: true,
    hamster: true,
    bunny: true,
    duck: true,
    red_panda: true,
    fox: true,
    crab: true,
    capybara: true,
    hedgehog: true,
    panda: true,
    tiger: true,
    penguin: true,
    frog: true,
    owl: true
  },

  // The pets that live on the Dock or the taskbar (src/dock). Independent of `enabled`, which is the pet on the pointer.
  dock: {
    enabled: true,
    pets: [{ id: 'puwpet:orange', presetId: null, wears: null }], // up to 5
    scale: 1.0, // 0.6 .. 1.6
    energy: 'normal', // 'calm' | 'normal' | 'lively'
    touch: true, // one can stroke them, pick them up and throw them
    icons: true, // they play with the icons
    climb: true, // they stand on windows too
    friends: true, // they play with each other
    music: true, // they listen when something plays
    season: true, // snow, solar terms, New Year
    eats: false, // a file that is dropped on one goes to the Recycle Bin or the Trash
    reminders: {
      // after so many minutes at the computer one of them says it
      water: { on: false, every: 60 },
      stand: { on: false, every: 45 },
      eyes: { on: false, every: 20 },
      late: { on: false, every: 30, at: '23:00' },
      own: { on: false, every: 30, text: '' }
    },
    toys: {
      ball: 'none', // 'none' | 'yarn' | 'rubber' | 'tennis'
      bowl: { on: false, at: 0.12, times: ['08:00', '18:00'] }, // at = how far from the left end of the Dock, 0 .. 1
      bed: { on: false, at: 0.88, from: '22:30', to: '07:00' }
    }
  },

  // General
  sounds: true,
  volume: 0.6,
  startWithWindows: false,
  hotkey: 'Alt+Shift+C', // the pet on the pointer on and off
  hideHotkey: 'Alt+Shift+H', // everything out of sight, and back

  greeted: '' // the last day on which the pets said what day it is
};

const I18N = {
  zh: {
    appName: 'MeowCursor',
    heroTitlePrefix: '你的指针是',
    heroDesc: '专属互动道具、猫爪印或小圆点精准标记点击位置。点击右上角头像可切换动物、配色与尺寸。',
    heroDescOwn: '当前保留系统原生指针，宠物会乖乖跟在指针旁边互动。',
    toggleActiveReplace: '已开启 · 替换系统指针',
    toggleActiveOwn: '已开启 · 跟随系统指针',
    togglePaused: '已暂停 · 使用系统指针',
    cursorSuffix: '指针',
    trayHint: '关闭此窗口后，宠物仍会继续留在桌面陪伴你。点击右下角托盘图标可随时重新打开。',
    trayHintMac: '关闭此窗口后，宠物仍会继续留在桌面陪伴你。点击顶部菜单栏图标可随时重新打开。',
    trayHintLinux: '关闭此窗口后，宠物仍会继续留在桌面陪伴你。点击系统托盘图标可随时重新打开。',
    macAccessibilityHint: '请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 MeowCursor，以启用点击/滚轮互动与隐藏原指针',
    quitApp: '退出 MeowCursor',
    allStates: '全部动作',
    settings: '设置',
    chooseAnimal: '选择你的动物',
    artStyleTitle: '模型风格',
    artStyleClay: '3D 软陶实拍',
    artStyleVector: '自由换色模型',
    dropHint: '拖入 .catcursor 或图片文件',
    addFile: '添加文件',
    exportFile: '导出 .catcursor',
    shadingTitle: '柔和光影',
    shadingDesc: '关闭后呈现扁平贴纸风格',
    outlineTitle: '贴纸白边',
    outlineDesc: '白色模切轮廓与柔和投影',
    outlineWidthTitle: '白边粗细',
    sizeTitle: '宠物尺寸',
    eyeRingTitle: '眼圈颜色',
    coloursSuffix: '配色',
    customColour: '自定义',
    pointerColour: '标记颜色',
    pointerSize: '标记大小',
    tabCursor: '指针',
    tabActions: '动作',
    tabGeneral: '通用',
    cursorIntro: '标记你精确点击的位置',
    alwaysInFrontTitle: '始终置顶于前方',
    alwaysInFrontDesc: '宠物永远不会遮挡点击标记',
    showEverywhereTitle: '在输入框中也显示',
    showEverywhereDesc: '悬停文字输入框时仍显示在光标旁',
    showInScreenshotsTitle: '在截屏和录屏中显示',
    showInScreenshotsDesc: '默认在截屏、录屏和屏幕共享中自动隐藏',
    hideInFullscreenTitle: '全屏时隐藏',
    hideInFullscreenDesc: '玩游戏、看视频、放映时自动让开，系统指针照常显示',
    yieldWhenTypingTitle: '打字时变淡',
    yieldWhenTypingDesc: '动一下鼠标就回来；毛绒宠物会跟着敲小键盘',
    modeThemed: '专属道具',
    modePaw: '猫爪印',
    modeDot: '小圆点',
    modeOwn: '系统原指针',
    pointerThemes: {
      yarn: '毛线球',
      fish: '小鱼干',
      bell: '金铃铛',
      bone: '小骨头',
      fly: '小飞虫',
      web: '小蛛网',
      seed: '葵花籽',
      carrot: '胡萝卜',
      droplet: '小水滴',
      bamboo: '嫩竹叶',
      berry: '红浆果',
      shell: '粉贝壳',
      yuzu: '小橘子',
      moon_bell: '月亮铃铛', fish_treat: '小鱼干', gold_coin: '招财金币', sapphire: '蓝宝石', heart_bread: '爱心面包', red_scarf: '红围巾', magnifier: '放大镜', swim_ring: '游泳圈', maple_leaf: '红枫叶', pearl: '大珍珠', onsen_towel: '温泉毛巾',
      apple: '小苹果', bamboo_shoot: '竹笋', meat: '小肉排', snowball: '小雪球', lotus_leaf: '荷叶', star: '小星星'
    },
    actionsIntro: '按需关闭不想要的互动动作',
    soundsTitle: '动物音效',
    soundsDesc: '点击、互动和音量键时的可爱叫声',
    volumeTitle: '音量大小',
    startWithWinTitle: '开机自动启动',
    startWithWinDesc: '登录 Windows 时自动运行',
    startWithMacDesc: '登录 macOS 时自动运行',
    startWithLinuxDesc: '登录桌面环境时自动运行',
    hotkeyTitle: '全局快捷键',
    hotkeyDesc: '一键开关指针宠物',
    hideHotkeyTitle: '全部隐藏',
    hideHotkeyDesc: '指针宠物和其他宠物一起藏起来，再按一次回来',
    hotkeyRecording: '请按下组合键...',
    languageTitle: '界面语言',
    languageDesc: '切换中文或 English',
    restoreCursorBtn: '立即恢复系统指针',
    stageHint: '在舞台上移动、点击、滚轮或快速晃动即可预览互动',
    importSuccess: '已导入自定义宠物',
    importError: '无法读取该文件，请使用 .catcursor / .png / .webp / .gif',
    exportSuccess: '已导出 .catcursor 宠物配置',
    states: {
      move: { label: '移动', desc: '跟着鼠标迈步小跑' },
      click: { label: '点击', desc: '点击时伸爪拍打' },
      drag: { label: '拖拽', desc: '拖动时被拎起晃悠小脚' },
      scroll: { label: '滚轮', desc: '滚动页面时蜷成球翻滚' },
      shake: { label: '晃动', desc: '快速甩鼠标会头晕翻肚皮' },
      rest: { label: '休息', desc: '静置片刻后蜷缩打盹 Zzz' },
      volume: { label: '音量键', desc: '按键盘音量键时兴奋跳起' },
      play: { label: '玩道具', desc: '点击或闲置时扑玩专属道具' },
      special: { label: '专属互动', desc: '每只动物按习性与光标互动的总开关' }
    },
    // {bar} = Dock 或 任务栏
    dock: {
      bar: '{bar}',
      title: '住在{bar}上的宠物',
      heading: '{bar}宠物',
      sub: '最多 5 只，自己散步、打盹、玩图标',
      desc: '和指针宠物互相独立，可以同时开。下面这个小{bar}可以直接上手摸、拎、扔。真的{bar}上，右键点宠物有菜单',
      add: '请一只',
      remove: '送走',
      colours: '配色',
      wears: '穿戴',
      picker: '给「{name}」换一只',
      size: '大小',
      energy: '性子',
      calm: '安静',
      normal: '普通',
      lively: '活泼',
      touch: ['摸和拎', '指针停上去能摸，按住能拎起来扔'],
      icons: ['玩图标', '拍一拍、闻一闻、从上面跳过'],
      climb: ['爬窗口', '自己会爬上去，也可以把它放上去'],
      friends: ['互相来往', '碰鼻子、舔毛、追着跑，困了挨着睡'],
      music: ['听声音', '放音乐时坐着摇，突然叮一声会竖起耳朵'],
      season: ['应景', '节气、下雪、新年有点小布置，平时有蝴蝶飞过'],
      reminders: '提醒',
      remindersDesc: '只算你坐在电脑前的时间，离开 5 分钟就重新计时。全屏、安静或隐藏时先不打扰',
      water: ['喝水', '喝口水吧'],
      stand: ['起身', '坐了好久啦，起来走走吧'],
      eyes: ['看远处', '看看远处，歇歇眼睛'],
      late: ['早点睡', '很晚啦，早点睡吧'],
      own: ['自己写一条', '比如：该接孩子了'],
      every: ['每', '分钟'],
      from: ['从', '起，半小时一次'],
      eats: ['喂文件', '把文件拖到宠物身上松手，它就替你丢进{trash}。默认关闭'],
      eatsAsk: '打开后，拖到宠物身上松手的文件会进{trash}。\n\n不会彻底删除：吃错了，去{trash}里还原就行。整个磁盘、系统和软件、桌面和文档这些文件夹本身，它不吃。\n\n要打开吗？',
      eatsNot: '这个很重要，我不能吃',
      // What they say on certain days: on the one that begins a solar term, from 春分 (the spring equinox) on, and on festivals
      days: {
        terms: [
          '春分，白天黑夜一样长', '清明，出去走走吧', '谷雨，喝杯新茶', '立夏啦，可以吃冰的了', '小满，刚刚好就很好', '芒种，忙归忙，记得歇会儿', '夏至，今天白天最长', '小暑，多喝水',
          '大暑，找个凉快地方趴着', '立秋了，晚上会凉一点', '处暑，大热天要走了', '白露，早晚加件衣服', '秋分，白天黑夜又一样长', '寒露，别着凉', '霜降，柿子红了', '立冬，北方饺子南方汤',
          '小雪，说不定真会下雪', '大雪，窝着最舒服', '冬至快乐，饺子还是汤圆？', '小寒，抱紧热水袋', '大寒，再熬一熬就立春了', '立春啦，春天来了', '雨水，出门带把伞', '惊蛰，小虫子都醒了'
        ],
        newYearEve: '今年最后一天，辛苦啦',
        newYear: '新年快乐！',
        springEve: '除夕啦，回家吃饭',
        springFestival: '过年好！恭喜发财',
        lanterns: '元宵节，吃汤圆',
        dragonBoat: '端午安康，给我留个粽子',
        qixi: '今天七夕，抱抱',
        midAutumn: '中秋快乐，今晚月亮好圆',
        christmas: '圣诞快乐！'
      },
      quiet: '安静一小时',
      quietTill: '安静到 {time}',
      hide: '全部隐藏',
      show: '全部显示',
      things: '玩具和家当',
      thingsDesc: '{bar}上的东西都能拖着换地方，点一下食盆会添粮',
      ball: '球',
      balls: { none: '不放', yarn: '毛线球', rubber: '弹力球', tennis: '网球' },
      bowl: ['食盆', '到点自动添粮'],
      bed: ['小床', '到点上床，到点起床'],
      tryOn: '在上面的小{bar}试试',
      treat: '给零食',
      herb: '给猫薄荷',
      feed: '添粮',
      play: '逗它玩',
      plays: { wand: '逗猫棒', dot: '红点', mouse: '发条老鼠', butterfly: '蝴蝶' },
      party: '开大会',
      menuThings: '玩具',
      menuChange: '换一只、换配色…',
      exact: ['精确贴合图标', '不授权也能用，只是图标位置是估算的，可能差一两个。授权后 macOS 才会告诉我们准确位置（辅助功能权限）'],
      exactAsk: '去授权',
      exactDone: '已授权',
      // 动作页上，非软陶宠物的说法
      states: {
        scroll: { label: '滚轮', desc: '滚动页面时打滚' },
        shake: { label: '晃动', desc: '快速甩鼠标会头晕' },
        rest: { label: '休息', desc: '坐下、伸懒腰，久了就睡着' },
        volume: { label: '音量键', desc: '调音量时叫一声' },
        play: { label: '零食', desc: '住在{bar}上时可以喂它' },
        special: { label: '抚摸', desc: '住在{bar}上时来回摸它会蹭手' }
      }
    },
    specialPerPetTitle: '逐只专属互动',
    specialPerPetDesc: '关掉后这只动物不再主动与光标互动（点它本体也不触发）',
    categories: {
      cats: '猫咪',
      dogs: '狗狗',
      spiders: '蜘蛛',
      small: '小宠',
      wild: '野生',
      custom: '自定义'
    }
  },
  en: {
    appName: 'MeowCursor',
    heroTitlePrefix: 'Your pointer is a ',
    heroDesc: 'Your animal’s themed toy, paw print, or dot marks your exact click spot. Click the avatar to customize.',
    heroDescOwn: 'Keeping your standard OS pointer while your animal walks happily right beside it.',
    toggleActiveReplace: 'On, in place of your pointer',
    toggleActiveOwn: 'On, walking beside your pointer',
    togglePaused: 'Paused, using your normal pointer',
    cursorSuffix: 'cursor',
    trayHint: 'Close this window and the pet keeps going. The icon near the clock brings this window back.',
    trayHintMac: 'Close this window and the pet keeps going. Click the menu bar icon anytime to bring it back.',
    trayHintLinux: 'Close this window and the pet keeps going. Click the system tray icon anytime to bring it back.',
    macAccessibilityHint: 'Grant Accessibility permission in System Settings → Privacy & Security → Accessibility for clicks & cursor hiding',
    quitApp: 'Quit MeowCursor',
    allStates: 'All states',
    settings: 'Settings',
    chooseAnimal: 'Choose your animal',
    artStyleTitle: 'Model style',
    artStyleClay: '3D Clay Sprite',
    artStyleVector: 'Custom Color Rig',
    dropHint: 'Drop a .catcursor or image file here',
    addFile: 'Add file',
    exportFile: 'Export .catcursor',
    shadingTitle: 'Shading',
    shadingDesc: 'Soft light and shadow — turn off for a flat look',
    outlineTitle: 'Sticker outline',
    outlineDesc: 'White die-cut border and soft drop shadow',
    outlineWidthTitle: 'Outline width',
    sizeTitle: 'Pet size',
    eyeRingTitle: 'Eye ring',
    coloursSuffix: 'colours',
    customColour: 'Custom',
    pointerColour: 'Marker colour',
    pointerSize: 'Marker size',
    tabCursor: 'Cursor',
    tabActions: 'Actions',
    tabGeneral: 'General',
    cursorIntro: 'Marks the exact spot you click',
    alwaysInFrontTitle: 'Always in front',
    alwaysInFrontDesc: 'Your animal never covers the click marker',
    showEverywhereTitle: 'Show everywhere',
    showEverywhereDesc: 'Also over text fields, beside the text cursor',
    showInScreenshotsTitle: 'Show in screenshots',
    showInScreenshotsDesc: 'Also in recordings and shared screens',
    hideInFullscreenTitle: 'Hide in full screen',
    hideInFullscreenDesc: 'Games, films and presentations get your normal pointer back',
    yieldWhenTypingTitle: 'Fade while you type',
    yieldWhenTypingDesc: 'Move the mouse and it is back. Plush pets type along instead',
    modeThemed: 'Pet toy',
    modePaw: 'Paw print',
    modeDot: 'Dot',
    modeOwn: 'Your own',
    pointerThemes: {
      yarn: 'Yarn ball',
      fish: 'Fish treat',
      bell: 'Cat bell',
      bone: 'Dog bone',
      fly: 'Tiny fly',
      web: 'Spider web',
      seed: 'Sunflower seed',
      carrot: 'Carrot',
      droplet: 'Water drop',
      bamboo: 'Bamboo leaf',
      berry: 'Berry',
      shell: 'Sea shell',
      yuzu: 'Yuzu orange',
      moon_bell: 'Moon bell', fish_treat: 'Fish treat', gold_coin: 'Gold coin', sapphire: 'Sapphire', heart_bread: 'Heart bread', red_scarf: 'Red scarf', magnifier: 'Magnifier', swim_ring: 'Swim ring', maple_leaf: 'Maple leaf', pearl: 'Pearl', onsen_towel: 'Onsen towel',
      apple: 'Apple', bamboo_shoot: 'Bamboo shoot', meat: 'Meat', snowball: 'Snowball', lotus_leaf: 'Lotus leaf', star: 'Star'
    },
    actionsIntro: 'Switch off any move you do not want',
    soundsTitle: 'Sounds',
    soundsDesc: 'The noises your animal makes',
    volumeTitle: 'Volume',
    startWithWinTitle: 'Start with Windows',
    startWithWinDesc: 'Opens automatically when you sign in',
    startWithMacTitle: 'Start at login',
    startWithMacDesc: 'Opens automatically when you log in to macOS',
    startWithLinuxTitle: 'Start at login',
    startWithLinuxDesc: 'Creates an XDG autostart entry for your desktop session',
    hotkeyTitle: 'Hotkey',
    hotkeyDesc: 'Turns the pet on your pointer on and off',
    hideHotkeyTitle: 'Hide everything',
    hideHotkeyDesc: 'All pets go out of sight; press it again and they are back',
    hotkeyRecording: 'Press shortcut...',
    languageTitle: 'Language',
    languageDesc: 'Switch between Chinese and English',
    restoreCursorBtn: 'Restore OS cursor now',
    stageHint: 'Move, click, scroll, or shake on the stage to preview',
    importSuccess: 'Imported custom pet',
    importError: 'Unsupported file. Use .catcursor, .png, .webp, or .gif',
    exportSuccess: 'Exported .catcursor preset',
    states: {
      move: { label: 'Move', desc: 'Walks after your mouse' },
      click: { label: 'Click', desc: 'Swats when you click' },
      drag: { label: 'Drag', desc: 'Lifted up & dangles while you drag' },
      scroll: { label: 'Scroll', desc: 'Curls into a ball and rolls' },
      shake: { label: 'Shake', desc: 'Gets dizzy and falls belly-up' },
      rest: { label: 'Rest', desc: 'Curls up and naps with Zzz' },
      volume: { label: 'Volume keys', desc: 'Jumps when you press volume keys' },
      play: { label: 'Toy play', desc: 'Pokes & plays with its cursor toy' },
      special: { label: 'Signature moves', desc: 'Master switch for per-pet cursor interactions' }
    },
    // {bar} = Dock or taskbar
    dock: {
      bar: '{bar}',
      title: 'Pets that live on the {bar}',
      heading: 'Pets on the {bar}',
      sub: 'Up to 5, each with a life of its own',
      desc: 'Independent of the pet on your pointer; have both if you like. Stroke, lift and throw them right here to try. On the real {bar} a right click on a pet opens its menu',
      add: 'Invite',
      remove: 'Send away',
      colours: 'colours',
      wears: 'Wears',
      picker: 'Instead of {name}',
      size: 'Size',
      energy: 'Temper',
      calm: 'Calm',
      normal: 'Normal',
      lively: 'Lively',
      touch: ['Touch them', 'Stroke them, pick them up and throw them'],
      icons: ['Play with icons', 'They pat them, sniff at them and hop over them'],
      climb: ['Climb windows', 'They go up by themselves, or you put them there'],
      friends: ['Be friends', 'They sniff, wash and chase each other, and sleep side by side'],
      music: ['Listen', 'They sway to music, and prick up their ears at a ping'],
      season: ['Seasons', 'Snow, solar terms, New Year, and now and then a butterfly'],
      reminders: 'Reminders',
      remindersDesc: 'Only time at the computer counts; after five minutes away it starts anew. Never in full screen, in a quiet hour, or while hidden',
      water: ['Drink', 'Time for a sip of water'],
      stand: ['Get up', 'You have been sitting for long. Take a little walk'],
      eyes: ['Rest your eyes', 'Look out of the window for a moment'],
      late: ['Go to bed', 'It is late. Time for bed?'],
      own: ['One of your own', 'For example: fetch the kids'],
      every: ['every', 'minutes'],
      from: ['from', 'on, twice an hour'],
      eats: ['Feed them files', 'Drop a file on a pet and it goes to the {trash}. Off unless you want it'],
      eatsAsk: 'From now on, a file that you drop on a pet goes to the {trash}.\n\nNothing is deleted for good: you can put it back from there. Whole disks, system files and programs, and folders like the desktop or your documents are not food.\n\nSwitch it on?',
      eatsNot: 'That one is important. I do not eat it',
      days: {
        terms: [
          'Spring equinox: day and night are equally long', 'Clear and Bright (清明): a good day for a walk', 'Grain Rain (谷雨): a cup of fresh tea?', 'Start of Summer (立夏): time for ice cream',
          'Grain Buds (小满): almost full is full enough', 'Grain in Ear (芒种): busy days, do take a break', 'Summer solstice: the longest day', 'Minor Heat (小暑): drink enough',
          'Major Heat (大暑): lie down somewhere cool', 'Start of Autumn (立秋): the evenings get cooler', 'End of Heat (处暑): the worst is over', 'White Dew (白露): take a jacket',
          'Autumn equinox: day and night are equally long again', 'Cold Dew (寒露): keep warm', 'Frost’s Descent (霜降): the persimmons are ripe', 'Start of Winter (立冬): dumplings or soup?',
          'Minor Snow (小雪): perhaps it will snow', 'Major Snow (大雪): best to stay curled up', 'Winter solstice: the longest night', 'Minor Cold (小寒): hug a hot-water bottle',
          'Major Cold (大寒): spring is two weeks away', 'Start of Spring (立春): here it comes', 'Rain Water (雨水): take an umbrella', 'Awakening of Insects (惊蛰): the bugs are up'
        ],
        newYearEve: 'The last day of the year. Well done!',
        newYear: 'Happy New Year!',
        springEve: 'Lunar New Year’s Eve: dinner with the family!',
        springFestival: 'Happy Lunar New Year!',
        lanterns: 'Lantern Festival: sweet dumplings!',
        dragonBoat: 'Dragon Boat Festival: save me a rice dumpling',
        qixi: 'Qixi, the Chinese Valentine’s Day: a hug?',
        midAutumn: 'Mid-Autumn Festival: look at that moon',
        christmas: 'Merry Christmas!'
      },
      quiet: 'Quiet for an hour',
      quietTill: 'Quiet until {time}',
      hide: 'Hide everything',
      show: 'Show everything',
      things: 'Toys and furniture',
      thingsDesc: 'Drag them to another place on the {bar}. A click fills the bowl',
      ball: 'Ball',
      balls: { none: 'None', yarn: 'Yarn', rubber: 'Rubber', tennis: 'Tennis' },
      bowl: ['Bowl', 'Filled at these times'],
      bed: ['Bed', 'They sleep in it from … to …'],
      tryOn: 'Try it on the little {bar} above',
      treat: 'Treat',
      herb: 'Catnip',
      feed: 'Fill the bowl',
      play: 'Play with them',
      plays: { wand: 'Feather', dot: 'Red dot', mouse: 'Clockwork mouse', butterfly: 'Butterfly' },
      party: 'All together',
      menuThings: 'Toys',
      menuChange: 'Another pet, other colours…',
      exact: ['Exact icons', 'Without permission the places of the icons are estimated and can be off by one or two. macOS only tells them to apps with the Accessibility permission'],
      exactAsk: 'Allow',
      exactDone: 'Allowed',
      // on the page about the actions, for the pets that are not made of clay
      states: {
        scroll: { label: 'Scroll', desc: 'Rolls over while you scroll' },
        shake: { label: 'Shake', desc: 'Gets dizzy when you shake the mouse' },
        rest: { label: 'Rest', desc: 'Sits, stretches, and falls asleep in the end' },
        volume: { label: 'Volume keys', desc: 'Says something when you change the volume' },
        play: { label: 'Snack', desc: 'Feed it while it lives on the {bar}' },
        special: { label: 'Petting', desc: 'Stroke it while it lives on the {bar}' }
      }
    },
    specialPerPetTitle: 'Per-pet signature moves',
    specialPerPetDesc: 'Off means this pet stops playing with the cursor (body clicks too)',
    categories: {
      cats: 'Cats',
      dogs: 'Dogs',
      spiders: 'Spiders',
      small: 'Small pets',
      wild: 'Wild',
      custom: 'Custom'
    }
  }
};

// Settings as they were saved, by this version or an older one, with everything that is missing filled in.
function complete(saved) {
  const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const fill = (base, over) => {
    const out = Object.assign({}, base, over);
    for (const k of Object.keys(base)) if (isPlain(base[k])) out[k] = fill(base[k], isPlain(over && over[k]) ? over[k] : {});
    return out;
  };
  return fill(DEFAULT_SETTINGS, isPlain(saved) ? saved : {});
}

// Settings with a change in them. A group (a plain object) keeps what the change does not mention, a list is replaced.
function patched(settings, change) {
  const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const out = Object.assign({}, settings);
  for (const [k, v] of Object.entries(change || {})) out[k] = isPlain(v) && isPlain(settings[k]) ? patched(settings[k], v) : v;
  return out;
}

// The texts about the pets on the Dock, which Windows calls the taskbar. Returns say(key, more words to fill in).
function dockTexts(language, platform) {
  const zh = language !== 'en', win = platform === 'win32';
  const words = {
    bar: win ? (zh ? '任务栏' : 'taskbar') : zh ? ' Dock ' : 'Dock',
    trash: win ? (zh ? '回收站' : 'Recycle Bin') : zh ? '废纸篓' : 'Trash'
  };
  return (key, more) => {
    const all = { ...words, ...more };
    const fill = (v) => {
      if (typeof v === 'string') return v.replace(/\{(\w+)\}/g, (_m, k) => all[k]).trim();
      return Array.isArray(v) ? v.map(fill) : Object.fromEntries(Object.entries(v).map(([k, t]) => [k, fill(t)]));
    };
    return fill(I18N[zh ? 'zh' : 'en'].dock[key]);
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DEFAULT_SETTINGS, I18N, complete, patched, dockTexts };
} else if (typeof window !== 'undefined') {
  window.MeowConfig = { DEFAULT_SETTINGS, I18N, complete, patched, dockTexts };
}
