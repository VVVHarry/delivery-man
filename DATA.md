# 地图数据、许可与重建

上海徐汇地图使用下列公开数据，在本地预处理后随游戏离线分发。道路、建筑和商户均有删减与游戏化处理，楼高缺失时按楼层或街区尺度估算。街景没有接入百度或高德，也没有使用街景照片贴图。小区道路、楼栋位置、门禁、室内、电梯、楼层及门牌由游戏按地址生成，不能用于实地找路。交警位置、交通、菜品和临时改道为模拟设定。

## 数据来源

| 数据 | 来源 | 许可 |
| --- | --- | --- |
| 道路、区界、公园、高架、河流、部分店名 | © OpenStreetMap 贡献者，经 [Geofabrik 上海 extract](https://download.geofabrik.de/asia/china/shanghai-latest.osm.pbf)（2026-12-11） | [ODbL 1.0](https://www.openstreetmap.org/copyright) |
| 建筑轮廓、部分楼高/层数 | [Overture Maps](https://overturemaps.org/) 2026-11-18.0 buildings | OpenStreetMap：ODbL 1.0；[中国建筑数据](https://doi.org/10.5281/zenodo.8174931)：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 场所与商户 POI | Overture Maps 2026-11-18.0 places | [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)，见 `assets/cdla-2.0.txt`，另有下列来源 |
| Overture 内的 Foursquare 场所数据 | Overture Maps places | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)，见 `assets/apache-2.0.txt` |
| Overture 内的 AllThePlaces 场所数据 | Overture Maps places | CC0 |

中国建筑数据作者：Qian Shi、Jiajun Zhu、Zhengyu Liu、Haonan Guo、Mengxi Liu、Zihong Liu、Xiaoping Liu。游戏对轮廓做了坐标转换、路侧裁切、简化和体量估算。Overture 场所数据还包括 Microsoft、Meta、Uberall、PinMeTo 和 OpenTravel 等来源。

## 派生文件

- `src/world/xuhui.json`：徐汇区裁剪后的路网、节点、区界、公园与部分店铺。
- `src/world/metropolis.json`：建筑轮廓与估算高度、商户索引、高架中心线和路名拼音。制作街景时，按场所名称识别学校、医院、公交站、邮筒、寺门和加油站；龙华塔使用数据中的轮廓中心和程序化七层塔身。
- `src/core/voice-clips.json`、`assets/sound/directions.mp3`：原创导航语句，使用 Fish Audio（s3-pro-free）生成，见 `assets/sound/CREDITS.txt`。
- `src/core/phone.json`、`assets/sound/phone.mp3`：骑手、店员、六种顾客声线，共 395 条电话录音。每种情境有五种表达，同一单再次来电会换用其他台词。时间索引与字幕配对，Fish Audio（s3-pro-free）预先合成，游戏运行时由 Web Audio 本地播放。

## 重建

需要 Python 3、`osmium`、`shapely>=2`、`networkx`、`pyarrow`、`pypinyin`，以及上海 `.osm.pbf` 和 Overture buildings/places 的 GeoParquet 分片。

```sh
python3 scripts/import_xuhui.py shanghai-latest.osm.pbf
python3 scripts/import_streetscape.py shanghai-latest.osm.pbf \
  buildings.parquet places.parquet
npm run build
```

地图导入脚本只读取本地文件。原始地理数据不随仓库分发。

## 电话音频

常规开发、构建和游戏运行直接使用已有音轨。要改写并重新合成电话对白，编辑 `scripts/call_voice.py`，准备 Python 3、FFmpeg、curl，在环境变量或本地 `.env.local` 中配置 `FISH_API_KEY`，执行 `python3 scripts/call_voice.py`，再运行 `npm run build`。只有重新合成时需要访问 Fish Audio 服务。`.env.local` 和合成缓存 `.voice-cache/` 不参与打包。
