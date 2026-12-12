# 地图数据、许可与重建

上海徐汇地图不是高德地图的实时镜像。完整的商用高德数据需要授权 Web 服务密钥，本项目改用公开数据，在本地预处理后随游戏离线分发。道路、建筑和商户均有删减与游戏化处理，楼高缺失时按楼层或街区尺度估算，不能作为测绘或导航依据。

## 数据来源

| 数据 | 来源 | 许可 |
| --- | --- | --- |
| 道路、区界、公园、高架、河流、部分店名 | © OpenStreetMap 贡献者，经 [Geofabrik 上海 extract](https://download.geofabrik.de/asia/china/shanghai-latest.osm.pbf)（2026-12-11） | [ODbL 1.0](https://www.openstreetmap.org/copyright) |
| 建筑轮廓、部分楼高/层数、商户 POI | [Overture Maps](https://overturemaps.org/) 2026-11-18.0 buildings / places | [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)，见 `assets/cdla-2.0.txt` |
| Overture 内的 Foursquare 场所数据 | Overture Maps places | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)，见 `assets/apache-2.0.txt` |
| Overture 内的 AllThePlaces 场所数据 | Overture Maps places | CC0 |

Overture 数据本身汇总了 OpenStreetMap、Microsoft、Meta、Foursquare、AllThePlaces 等来源。重新分发本项目的派生数据时，请保留以上署名与许可说明。

## 派生文件

- `src/world/xuhui.json`：徐汇区裁剪后的路网、节点、区界、公园与部分店铺。
- `src/world/metropolis.json`：建筑轮廓与估算高度、商户索引、高架中心线、水面和路名拼音。
- `src/core/voice-clips.json`、`assets/sound/directions.mp3`：原创导航语句，使用 Fish Audio（s3-pro-free）生成，见 `assets/sound/CREDITS.txt`。

## 重建

需要 Python 3、`osmium`、`shapely>=2`、`networkx`、`pyarrow`、`pypinyin`，以及上海 `.osm.pbf` 和 Overture buildings/places 的 GeoParquet 分片。

```sh
python3 scripts/import_xuhui.py shanghai-latest.osm.pbf
python3 scripts/import_streetscape.py shanghai-latest.osm.pbf \
  buildings.parquet places.parquet
npm run build
```

脚本只读取本地文件，不会在游戏运行时访问网络。原始地理数据不随仓库分发。
