// Excalidraw's zh-CN leaves these out (its `t` then shows the English): the desktop board's own words
// (src/board/chrome: toolbar.rs tool_label, hints, the colour and font pickers…), and ours where the
// desktop has none. Merged into the locale as it loads (vite.ts), only where zh-CN has nothing, so
// an upstream translation wins once there is one. Excalidraw+ sign-up and upgrade stay out: hidden.
export const ZH_CN = {
  labels: {
    textColor: "文字颜色",
    pressure: "压感",
    pressure_constant: "恒定",
    pressure_variable: "可变",
    you: "你",
    minimap: "小地图",
    zoom: "缩放",
    removeFrame: "移除画框",
    toggleWrap: "包裹或解除包裹选中内容",
    boxSelectionMode: "框选",
    boxSelectionContain: "包围",
    boxSelectionOverlap: "相交",
    showHints: "显示提示",
    inputDevice: "输入设备",
    inputDeviceTrackpad: "触控板",
    inputDeviceMouse: "鼠标",
  },
  buttons: { zoomToFit: "缩放以适应所有元素", reset: "重置" },
  toolBar: { stickynote: "便签", autoshape: "画出形状", bucketfill: "油漆桶" },
  bucketfill: { noRegion: "这里找不到可填充的封闭区域。", tooComplex: "这个区域太复杂，无法填充。" },
  element: { stickynote: "便签" },
  hints: {
    stickynote: "点击放置便签，或拖动调整大小",
    autoshape: "画出矩形、圆、菱形、直线或箭头",
    resizeStickyNote: "按住{{shortcut_1}}可以自由缩放，按住{{shortcut_2}}可以从中间缩放",
    toggleArrowhead: "双击切换箭头端点",
    cycleSelection: "{{shortcut}}+点击可以轮流选中重叠的元素，拖动可以复制",
  },
  colorPicker: {
    invalidColor: "不是有效的颜色",
    invalidHexLength: "十六进制值必须为 3、4、6 或 8 个字符",
    topPicksTip: "提示：把任意颜色拖到常用颜色上即可固定",
    resetTopPicks: "恢复默认常用颜色",
  },
  fontList: { topPicksTip: "提示：把任意字体拖到常用字体上即可固定", resetTopPicks: "恢复默认常用字体" },
  fileDrop: {
    replace: "松开以替换画布内容",
    add: "松开以添加到画布",
    importLibrary: "松开以导入素材库",
    replaceHint: "按住 <shift>Shift</shift> 保留现有内容",
    keepHint: "现有内容会保留",
    libraryHint: "素材库文件会追加进来",
    replacedToast: "已替换内容，按 {{shortcut}} 撤销",
  },
  mermaid: {
    loadError: "没能载入 Mermaid，请检查网络后重试。",
    loadErrorReload: "没能载入 Mermaid，请重新载入页面后重试。",
    reload: "重新载入",
  },
  chat: { placeholder: { hint: "目前支持流程图、时序图、类图、状态图和实体关系图" } },
};
