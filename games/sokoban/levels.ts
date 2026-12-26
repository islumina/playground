function room(name: string, par: number, layout: string) {
  const rows = layout.trim().split('\n')
  const width = rows[0]!.length
  const tiles = rows.join('')
  const positions = (symbol: string) => [...tiles].flatMap((c, i) => c === symbol ? [i] : [])
  const crates = positions('$')
  const goals = positions('.')
  if (rows.some(row => row.length !== width || !/^#[ @$.#]*#$/.test(row)) ||
    positions('@').length !== 1 || !crates.length || crates.length !== goals.length) throw Error(name)
  return { name, par, width, height: rows.length, tiles, crates, goals, player: tiles.indexOf('@') }
}

export const levels = [
  room('First delivery', 2, `
########
###  ###
#     ##
# @$ . #
##    ##
###  ###
########`),
  room('Around the bend', 4, `
########
##   .##
#     ##
#  $   #
#  @ # #
###   ##
########`),
  room('Twin bays', 5, `
########
# .  . #
#      #
## $ $ #
#  @   #
##  #  #
########`),
  room('Switchback', 6, `
########
# .  # #
#   $  #
## #   #
#  $  .#
# @  ###
########`),
  room('Freight lift', 8, `
########
#. #  .#
#      #
# $  $ #
#  $   #
# .  @##
########`),
  room('Narrow passage', 10, `
########
# .  . #
# #  # #
#  $$  #
#  @ $ #
# . #  #
########`),
  room('Cross traffic', 11, `
########
#..  # #
#  $   #
# # $  #
#  $ # #
# @   .#
########`),
  room('Last shipment', 12, `
########
#...   #
#  # . #
#  $$  #
# $  $ #
#   @ ##
########`),
]
export type Level = typeof levels[number]
