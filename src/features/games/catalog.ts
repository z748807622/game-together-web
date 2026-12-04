/** 首页游戏列表的数据源；新增玩法时在这里追加一项即可。 */
export interface GameEntry {
  /** 稳定 id，用作列表 key */
  id: string
  /** 游戏名 */
  name: string
  /** 封面上的短标识 */
  mark: string
  /** 列表里的一句话介绍 */
  description: string
  /** 进入游戏的路由 */
  path: string
  /** 人数范围 */
  players: string
  /** 玩法标签 */
  tags: readonly string[]
  /** 独立静态页：跳转时整页加载，而不是走 React Router */
  external?: boolean
}

export const GAMES: readonly GameEntry[] = [
  {
    id: 'quiz',
    name: '知识抢答',
    mark: '抢',
    description: '房主选择题目分类，全员准备后开始抢答。答得越快越准，得分越高。',
    path: '/quiz',
    players: '1–16 人',
    tags: ['实时抢答', '计分排名'],
  },
  {
    id: 'bulls',
    name: '猜数字',
    mark: '猜',
    description: '两人各设一个 4 位暗号，轮流猜；先凑齐 4 个全对的人获胜。',
    path: '/games/bulls.html',
    players: '2 人',
    tags: ['回合制', '双人对战'],
    external: true,
  },
  {
    id: 'plane',
    name: '打飞机',
    mark: '机',
    description: '2–4 人合作纵版射击，共享分数，一起打波次和 Boss。',
    path: '/games/plane.html',
    players: '2–4 人',
    tags: ['实时合作', 'Boss 战'],
    external: true,
  },
]
