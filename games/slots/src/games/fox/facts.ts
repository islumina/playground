import type { Facts } from '../index.ts'

export const facts: Facts = {
  zh: ['243 路，由左到右。各輪的同種圖案數相乘就是路數，賠率再乘上路數。', '狐狸站上哪一輪，那一輪就當作任何圖案，只算 1 個。', '狐狸還在就免費再轉，每轉往左走一輪，倍數加 1，最高 ×5。'],
  en: ['243 ways, left to right. Multiply how many of the symbol each reel shows to get the ways. Each way pays.', 'A fox stands in for everything on its reel and counts as one.', 'While a fox is in view the spins are free. Each one moves it a reel to the left and adds 1 to the multiplier, up to 5.'],
}
