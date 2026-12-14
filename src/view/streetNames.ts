import { signs } from '../world/metropolis'

// The survey only covers Xuhui. These are the other city's street names.
const local: Record<string, string> = {
  滨江路: 'Binjiang Rd.',
  北环路: 'Beihuan Rd.',
  西浦路: 'Xipu Rd.',
  船坞街: 'Chuanwu St.',
  临港路: 'Lingang Rd.',
  汀兰路: 'Tinglan Rd.',
  西港大道: 'Xigang Ave.',
  纺织路: 'Fangzhi Rd.',
  红枫街: 'Hongfeng St.',
  老码头街: 'Laomatou St.',
  复兴里: 'Fuxing Li',
  石库门路: 'Shikumen Rd.',
  杏花街: 'Xinghua St.',
  江湾路: 'Jiangwan Rd.',
  东湖街: 'Donghu St.',
  惠民路: 'Huimin Rd.',
  安和大道: 'Anhe Ave.',
  仁安路: "Ren'an Rd.",
  桃源路: 'Taoyuan Rd.',
  新虹路: 'Xinhong Rd.',
  远洋路: 'Yuanyang Rd.',
  金桥路: 'Jinqiao Rd.',
  东站路: 'Dongzhan Rd.',
  环东路: 'Huandong Rd.',
  盐仓街: 'Yancang St.',
  北外滩路: 'Beiwaitan Rd.',
  昌平坊: 'Changping Fang',
  思南路: 'Sinan Rd.',
  东仓路: 'Dongcang Rd.',
  昆明路: 'Kunming Rd.',
  广丰路: 'Guangfeng Rd.',
  中兴路: 'Zhongxing Rd.',
  天潼路: 'Tiantong Rd.',
  华亭路: 'Huating Rd.',
  昌里路: 'Changli Rd.',
  吉安街: "Ji'an St.",
  长平路: 'Changping Rd.',
  永安路: "Yong'an Rd.",
  梧桐路: 'Wutong Rd.',
  梦花街: 'Menghua St.',
  青浦街: 'Qingpu St.',
  北滨江路: 'Beibinjiang Rd.',
  虹桥: 'Hongqiao Bridge',
  外卖大桥: 'Waimai Bridge',
  东大桥: 'Dongdaqiao Bridge',
  南滨江路: 'Nanbinjiang Rd.',
  临水街: 'Linshui St.',
  瑞金路: 'Ruijin Rd.',
  学府路: 'Xuefu Rd.',
  康城路: 'Kangcheng Rd.',
  兰亭街: 'Lanting St.',
  南湖路: 'Nanhu Rd.',
  龙华街: 'Longhua St.',
  春申路: 'Chunshen Rd.',
  南环路: 'Nanhuan Rd.',
  海棠弄: 'Haitang Ln.',
  柳林斜路: 'Liulinxie Rd.',
}

const suffix: Record<string, string> = { RD: 'Rd.', ST: 'St.', AVE: 'Ave.', LN: 'Ln.' }
const section: Record<string, string> = { BEI: 'N', NAN: 'S', DONG: 'E', XI: 'W', ZHONG: 'M' }
const titleCase = (word: string) => word[0] + word.slice(1).toLowerCase()

export function streetCaption(name: string) {
  if (local[name]) return local[name]
  const roman = signs[name]
  if (!roman) return ''
  const lane = roman.match(/^([A-Z]+)LU\s*(\d+)\s+LN$/)
  if (lane) return `Ln. ${lane[2]}, ${titleCase(lane[1])} Rd.`
  const [word, type] = roman.split(' ')
  // 宛平南路 is a section of 宛平路, but 湖南路 is simply Hunan Rd.
  const part = /^.{2,}[东西南北中][路街]$/.test(name) && word.match(/(BEI|NAN|DONG|XI|ZHONG)$/)
  const stem = part ? word.slice(0, part.index) : word
  return `${titleCase(stem)} ${suffix[type]}${part ? ` (${section[part[1]]})` : ''}`
}
