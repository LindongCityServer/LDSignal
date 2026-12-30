# LDSignal 1.8.70

更新道路控制、道口设备联动与遥控器。发布源码与 1.8.70 road 安装包一致。

使用基岩版 1.26.60 和 Beta APIs。升级前备份世界、旧包与自定义内容。安装附件中的 mcaddon，或同时更新行为包和资源包。资源包内含 PBR 材质，保留原有 PBR 设置。校验值见 SHA256SUMS.txt。

当前发布源码位于 BP 和 RP。旧版构建工具与预览仅供历史参考。
使用 python release.py 从当前源码打包，输出位于 release-build。覆盖包按原世界配置选择，无需同时启用 PBR 与 RTX。
