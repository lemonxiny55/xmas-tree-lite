# xmas-tree-lite

轻量触屏版 3D 粒子圣诞树（纯前端静态页面，适合在手机浏览器及微信内置浏览器中直接打开）。

基于 [Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo)（MIT License）精简改造：

- 移除 MediaPipe 手势识别与摄像头权限请求，零外部模型/wasm 加载
- 移除照片墙与图片预加载逻辑，保留全部 3D 粒子圣诞树、辉光（Bloom）、树顶五角星与飘雪效果
- 触屏防下拉误触（`touch-action: none`、`overscroll-behavior: none`），支持单指旋转、双指缩放与底部悬浮按钮一键切换「树形聚拢 / 星云散开」
- 竖屏自适应相机视距与雾效补偿，Three.js 与 Cinzel 字体全部本地化至 `vendor/`，无海外 CDN 依赖
