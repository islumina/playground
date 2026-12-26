import { zh } from '../../../../src/ui/locale.ts'

export type Lang = 'zh' | 'en'
export const lang: Lang = zh ? 'zh' : 'en'

const words = {
  zh: {
    points: '虛擬點數', bet: '押注', win: '贏得', free: '免費', spin: '轉', refill: '補 10,000 點', info: '賠率', sound: '音效', close: '關閉', games: '遊戲',
    less: '減少押注', more: '增加押注', play: '虛擬點數，不能兌換', rtp: 'RTP', hit: '中獎率', most: '單局上限', feature: '功能', oneIn: '局一次', about: '約',
    past: '紀錄', replay: '重播', round: '局', seed: 'Seed', failed: '載入失敗，請換一款或重新整理',
    back: '拿回押注以上', lines: '20 條線', lowered: '點數不夠，押注改為', unsaved: '（不存檔）', fixed: '網址指定，不存檔', badSeed: '網址的 seed 格式不對，照常存檔',
    hash: '目前 seed 的 SHA-256', spent: '上一個 seed', renew: '換新 seed，公開目前的', liveSeed: '這個 seed 還在用，換新後才能看',
  },
  en: {
    points: 'Virtual points', bet: 'Bet', win: 'Win', free: 'Free', spin: 'Spin', refill: 'Get 10,000 points', info: 'Pays', sound: 'Sound', close: 'Close', games: 'Games',
    less: 'Lower bet', more: 'Raise bet', play: 'Play points only, no cash value', rtp: 'RTP', hit: 'Hit rate', most: 'Round limit', feature: 'Feature', oneIn: 'rounds', about: '1 in',
    past: 'History', replay: 'Replay', round: 'Round', seed: 'Seed', failed: 'Could not load. Pick another game or refresh.',
    back: 'Bet back or more', lines: '20 lines', lowered: 'Not enough points. Bet is now', unsaved: ' (not saved)', fixed: 'from the address, not saved', badSeed: 'The seed in the address is not valid. Playing your saved game.',
    hash: 'SHA-256 of the current seed', spent: 'Last seed', renew: 'Start a new seed and show this one', liveSeed: 'That seed is still in play. Start a new one to look at it.',
  },
} satisfies Record<Lang, Record<string, string>>

export const text = words[lang]
export const number = new Intl.NumberFormat('en-US')
