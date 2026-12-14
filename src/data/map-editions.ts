/* 校订以作者、首句查得本次星表编号。新增题咏另编，不挤占原卷。
 * quote 须见于底本，key 供跨诗、跨地点选篇使用。地望据 tools/map-sources.md。 */
import type { MapPoem } from './places';
export interface Edition {
  at:string; author:string; starts:string; key?:string; quote?:string;
  title?:string; role?:MapPoem['role']; note?:string;
  removeFrom?:string;
  excludeLinks?:string[]; // 同名异地等误读，连正文中的自动指向一并排除
}
export const EDITOR_ONLY=new Set([
  'qimen-anhui','qingliang','shihu','feilai','chan','huashan-wu','jiuquan','zhangye','jincheng','juyan','yinshan',
  'qinghai','qilian','helan','xiaoguan','longshan','daizhou',
]); // 仅收经校订的同名地作品
export const EDITIONS:Edition[] = [
  {at:'jiuyi',author:'黄甲',starts:'第八峰高是桂林',role:'写此地',removeFrom:'guilin',excludeLinks:['guilin'],
    note:'题咏九疑山桂林峰，见《九疑山志》卷七。'},
  ...['五湖西岸孤绝处','过午曾云未肯开'].map(starts=>({
    at:'huashan-wu',author:'范成大',starts,role:'题中有地' as const,removeFrom:'huashan',excludeLinks:['huashan'],
    note:'循吴中地望，参《吴都文粹续集》卷三十三。'})),
  {at:'quanzhou',author:'王十朋',starts:'北望中原万里遥',role:'写此地',removeFrom:'luoyang',excludeLinks:['luoyang'],
    note:'所咏为泉州洛阳桥。参《泉州晚报》2025 年 6 月 6 日《泉州古桥碑》。'},
  {at:'chuzhou-huai',author:'张祜',starts:'柘岸齐空远',role:'写此地',removeFrom:'changmen',
    note:'题中北阊门在楚州，图取淮安一带。见《永乐大典》引《元一统志》。'},
  ...['黟祁二邑水分源','步下新船试水初','上得船来恰对山','当面峰头些子云','选甚天时晴未晴','无家不住曲溪边']
    .map(starts=>({at:'qimen-anhui',author:'杨万里',starts,role:'写此地' as const,removeFrom:'changmen',
      note:'此阊门在祁门县。见《诚斋集》卷三十四《过阊门溪》诗序。'})),
  {at:'changmen',author:'黄宗德',starts:'姑苏西去是阊门',role:'诗中有地',
    note:'诗中并举姑苏阊门与祁山同名之地。'},
  {at:'fengqiao',key:'boat',author:'张继',starts:'月落乌啼霜满天',quote:'夜半钟声到客船',
    note:'依诗碑页读作“渔火”，星表整理本作“渔父”。'},
  {at:'fengqiao',key:'pillow',author:'陆游',starts:'七年不到枫桥寺',quote:'客枕依然半夜钟'},
  {at:'fengqiao',key:'mooring',author:'吴文英',starts:'锦带吴钩',title:'荔枝香近·锦带吴钩',
    quote:'船傍枫桥系',role:'诗中有地',note:'词中有枫桥、吴娃市。仅以句中地名相联。'},
  {at:'hanshansi',key:'echo',author:'周弼',starts:'江枫吟咏工',quote:'犹闻半夜钟'},
  {at:'hanshansi',key:'temple',author:'李龏',starts:'吴王旧迹水烟移',quote:'稻花风里乱蝉悲',role:'写此地'},
  {at:'changmen',key:'gate',author:'白居易',starts:'阊门四望郁苍苍',quote:'乌鹊桥红带夕阳',role:'写此地'},
  {at:'changmen',key:'return',author:'贺铸',starts:'重过阊门万事非',title:'鹧鸪天·重过阊门万事非',
    quote:'同来何事不同归',role:'写此地',note:'又题《半死桐》。参苏州市地方志办公室《悲情最是“贺梅子”》。'},
  {at:'changmen',key:'night',author:'周密',starts:'春露沾衣夜气浓',quote:'一片蛙声月色中',role:'写此地'},
];
