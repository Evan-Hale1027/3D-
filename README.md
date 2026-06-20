# 3D Rubik's Cube

本目录是一个纯静态 3D 三阶魔方网站。

- `index.html` 是入口页面。
- `app.js` 负责 Three.js 场景、魔方状态、打乱和还原动画。
- `three.module.js` 和 `OrbitControls.js` 已经放在本地，不依赖 CDN。

推荐用本地静态服务器打开，例如：

```powershell
python -m http.server 4173
```

然后访问 `http://127.0.0.1:4173/`。
