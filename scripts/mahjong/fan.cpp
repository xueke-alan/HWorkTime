#include "fan_calculator.h"
#include <cstring>
using namespace mahjong;

// Tile indices use the competition agent's W/T/B/F/J ordering.
static uint8_t input[48];
static fan_table_t fans;
static tile_t tile(int n) { return static_cast<tile_t>((n/9+1)*16+n%9+1); }

extern "C" {
uint8_t* fan_input() { return input; }
int fan_score(int length, int pack_count, int win, int flags, int seat, int wind) {
    if (length < 1 || length > 13 || pack_count < 0 || pack_count > 4 ||
        length + 3 * pack_count != 13 || win < 0 || win >= 34) return -1;
    calculate_param_t p{};
    p.hand_tiles.tile_count = length;
    p.hand_tiles.pack_count = pack_count;
    for(int i=0;i<length;i++) p.hand_tiles.standing_tiles[i]=tile(input[i]);
    for(int i=0;i<pack_count;i++) {
        const auto* m = input + 16 + i*3;
        p.hand_tiles.fixed_packs[i] = make_pack(m[2],m[0],tile(m[1]));
    }
    p.win_tile = tile(win);
    p.win_flag = flags;
    p.seat_wind = static_cast<wind_t>(seat);
    p.prevalent_wind = static_cast<wind_t>(wind);
    std::memset(fans,0,sizeof(fans));
    return calculate_fan(&p,&fans);
}
int fan_count(int i) { return i < FAN_TABLE_SIZE ? fans[i] : -1; }
int fan_value(int i) { return fan_value_table[i]; }
const char* fan_label(int i) { return fan_name[i]; }
}
