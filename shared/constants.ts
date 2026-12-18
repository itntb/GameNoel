import type {
  CharacterSkin,
  CosmeticItemDef,
  CosmeticSlot,
  OrnamentKind,
  PowerUpType,
  QuizQuestion,
} from './types.js';

// Large Winter Wonderland map designed for ~50 concurrent players
export const MAP_WIDTH = 3200;
export const MAP_HEIGHT = 2400;

export const SERVER_TICK_RATE = 30;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_RATE;

export const PLAYER_RADIUS = 20;
export const PLAYER_SPEED = 270; // Slightly faster for the larger map
export const PLAYER_SPEED_BOOST_MULT = 1.4;
export const PLAYER_MAX_HP = 3;

export const SNOWBALL_SPEED = 580;
export const SNOWBALL_RADIUS = 8;
export const MEGA_SNOWBALL_RADIUS = 16;
export const SNOWBALL_COOLDOWN_MS = 380;
export const SNOWBALL_LIFETIME_MS = 1400;

export const FREEZE_DURATION_MS = 15000;
export const INVULNERABLE_DURATION_MS = 2000;
export const SHIVER_DURATION_MS = 900;
export const FIREWORK_COOLDOWN_MS = 3200;

export const ARENA_DURATION_SECONDS = 150;
export const TREE_TARGET_ORNAMENTS = 25;
export const MAX_BOTS_PER_ROOM = 12;
export const SINGLE_ROOM_CODE = 'NOEL';

export interface RectObstacle {
  id: string;
  kind: 'cabin' | 'snow_wall' | 'workshop' | 'cafe';
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export interface CircleZone {
  id: string;
  x: number;
  y: number;
  r: number;
  label?: string;
}

export interface NamedZone {
  id: string;
  name: string;
  emoji: string;
  x: number;
  y: number;
  r: number;
  color: string;
}

// 1. Central Giant Christmas Tree & Secret Gift Chest
export const CENTER_TREE: CircleZone = {
  id: 'center_tree',
  x: 1600,
  y: 1160,
  r: 72,
};

export const SECRET_GIFT_CHEST: CircleZone = {
  id: 'secret_gift_chest',
  x: 1600,
  y: 1290,
  r: 38,
};

// 9 Secret Gift Chests — 1 in EVERY festive zone so players can open gifts anywhere!
export const SECRET_GIFT_CHESTS: CircleZone[] = [
  { id: 'chest_plaza', x: 1600, y: 1290, r: 34, label: '🎁 Quà Quảng Trường' },
  { id: 'chest_campfire', x: 1600, y: 585, r: 32, label: '🎁 Quà Trại Lửa' },
  { id: 'chest_ice', x: 1600, y: 1630, r: 32, label: '🎁 Quà Hồ Băng' },
  { id: 'chest_workshop', x: 640, y: 1265, r: 32, label: '🎁 Quà Xưởng Santa' },
  { id: 'chest_reindeer', x: 2560, y: 1185, r: 32, label: '🎁 Quà Tuần Lộc' },
  { id: 'chest_snowman', x: 640, y: 455, r: 32, label: '🎁 Quà Người Tuyết' },
  { id: 'chest_candy', x: 2560, y: 455, r: 32, label: '🎁 Quà Rừng Kẹo' },
  { id: 'chest_cocoa', x: 700, y: 1880, r: 32, label: '🎁 Quà Quán Cacao' },
  { id: 'chest_firework', x: 2580, y: 1965, r: 32, label: '🎁 Quà Đồi Pháo Hoa' },
];

// 2. Huge Frozen Ice Skating Pond (South)
export const ICE_POND: CircleZone = {
  id: 'ice_pond',
  x: 1600,
  y: 1920,
  r: 255,
};

// 3. Cozy Campfire Plaza (North)
export const CAMPFIRE: CircleZone = {
  id: 'campfire',
  x: 1600,
  y: 480,
  r: 32,
};

// 4. Firework Starlight Hill (Southeast - faster firework celebration zone!)
export const FIREWORK_HILL: CircleZone = {
  id: 'firework_hill',
  x: 2580,
  y: 1860,
  r: 210,
};

// 9 Distinct Festive Areas across the 3200x2400 Winter Wonderland
export const MAP_ZONES: NamedZone[] = [
  { id: 'plaza', name: 'Quảng Trường Cây Thông', emoji: '🎄', x: 1600, y: 1200, r: 300, color: '#fde047' },
  { id: 'campfire_zone', name: 'Trại Lửa Ấm Áp', emoji: '🔥', x: 1600, y: 480, r: 220, color: '#fb923c' },
  { id: 'ice_zone', name: 'Hồ Băng Trượt', emoji: '⛸️', x: 1600, y: 1920, r: 260, color: '#38bdf8' },
  { id: 'workshop_zone', name: 'Xưởng Quà Santa', emoji: '🎁', x: 540, y: 1200, r: 260, color: '#f43f5e' },
  { id: 'reindeer_zone', name: 'Bãi Xe Tuần Lộc', emoji: '🦌', x: 2660, y: 1200, r: 260, color: '#d97706' },
  { id: 'snowman_zone', name: 'Công Viên Người Tuyết', emoji: '⛄', x: 640, y: 500, r: 240, color: '#e2e8f0' },
  { id: 'candy_zone', name: 'Rừng Kẹo Gậy', emoji: '🍬', x: 2560, y: 500, r: 240, color: '#ec4899' },
  { id: 'cocoa_zone', name: 'Quán Cacao Nóng', emoji: '☕', x: 640, y: 1880, r: 240, color: '#a16207' },
  { id: 'firework_zone', name: 'Đồi Pháo Hoa Ngắm Sao', emoji: '🎆', x: 2580, y: 1860, r: 220, color: '#a855f7' },
];

export const RECT_OBSTACLES: RectObstacle[] = [
  // Santa's Workshop (West)
  { id: 'workshop_main', kind: 'workshop', x: 340, y: 1090, w: 200, h: 140, label: '🎁 Xưởng Quà Santa' },
  // Hot Cocoa & Gingerbread Café (Southwest)
  { id: 'cocoa_cafe', kind: 'cafe', x: 460, y: 1790, w: 180, h: 120, label: '☕ Quán Cacao Nóng' },
  // Reindeer Barn (East)
  { id: 'reindeer_barn', kind: 'cabin', x: 2660, y: 1080, w: 190, h: 130, label: '🦌 Trạm Tuần Lộc' },
  // Cozy Cabins near Snowman Park & Candy Forest
  { id: 'cabin_nw', kind: 'cabin', x: 520, y: 310, w: 150, h: 100 },
  { id: 'cabin_ne', kind: 'cabin', x: 2510, y: 310, w: 150, h: 100 },
  { id: 'cabin_sw_mid', kind: 'cabin', x: 980, y: 1620, w: 130, h: 90 },
  { id: 'cabin_se_mid', kind: 'cabin', x: 2090, y: 1620, w: 130, h: 90 },
  { id: 'cabin_nw_mid', kind: 'cabin', x: 980, y: 740, w: 130, h: 90 },
  { id: 'cabin_ne_mid', kind: 'cabin', x: 2090, y: 740, w: 130, h: 90 },
  // Snow barricades for tactical snowball arena cover
  { id: 'wall_left_1', kind: 'snow_wall', x: 1120, y: 1130, w: 36, h: 140 },
  { id: 'wall_right_1', kind: 'snow_wall', x: 2044, y: 1130, w: 36, h: 140 },
  { id: 'wall_top', kind: 'snow_wall', x: 1530, y: 840, w: 140, h: 34 },
  { id: 'wall_bottom', kind: 'snow_wall', x: 1530, y: 1540, w: 140, h: 34 },
];

export const PINE_TREES: CircleZone[] = [
  // Border & scattered evergreen pines
  { id: 'pine_1', x: 180, y: 180, r: 34 },
  { id: 'pine_2', x: 960, y: 180, r: 30 },
  { id: 'pine_3', x: 2240, y: 180, r: 30 },
  { id: 'pine_4', x: 3020, y: 180, r: 34 },
  { id: 'pine_5', x: 160, y: 800, r: 32 },
  { id: 'pine_6', x: 3040, y: 800, r: 32 },
  { id: 'pine_7', x: 160, y: 1600, r: 32 },
  { id: 'pine_8', x: 3040, y: 1600, r: 32 },
  { id: 'pine_9', x: 180, y: 2220, r: 34 },
  { id: 'pine_10', x: 1020, y: 2220, r: 30 },
  { id: 'pine_11', x: 2180, y: 2220, r: 30 },
  { id: 'pine_12', x: 3020, y: 2220, r: 34 },
];

// Decorative Snowmen in Snowman Park (Northwest)
export const GIANT_SNOWMEN: CircleZone[] = [
  { id: 'sm_1', x: 520, y: 580, r: 28 },
  { id: 'sm_2', x: 740, y: 520, r: 32 },
  { id: 'sm_3', x: 660, y: 660, r: 24 },
];

// Decorative Candy Canes in Candy Cane Forest (Northeast)
export const CANDY_CANES: CircleZone[] = [
  { id: 'cc_1', x: 2440, y: 540, r: 20 },
  { id: 'cc_2', x: 2640, y: 490, r: 20 },
  { id: 'cc_3', x: 2560, y: 650, r: 20 },
  { id: 'cc_4', x: 2740, y: 600, r: 20 },
];

export const RED_SPAWN = { x: 260, y: 1200 };
export const BLUE_SPAWN = { x: 2940, y: 1200 };

export const QUICK_EMOTES = ['🎅', '🎄', '❄️', '🎁', '😂', '❤️'];

export const CHARACTER_SKINS: { id: CharacterSkin; label: string; emoji: string }[] = [
  { id: 'santa', label: 'Ông Già Noel', emoji: '🎅' },
  { id: 'elf', label: 'Yêu Tinh', emoji: '🧝' },
  { id: 'reindeer', label: 'Tuần Lộc', emoji: '🦌' },
  { id: 'snowman', label: 'Người Tuyết', emoji: '☃️' },
];

export const ORNAMENT_KINDS: OrnamentKind[] = [
  'bauble_red',
  'bauble_gold',
  'candy_cane',
  'bell',
  'star',
];

export const COSMETIC_SLOT_LABELS: Record<CosmeticSlot, string> = {
  eyewear: '👓 Kính',
  head: '👑 Đầu',
  back: '🪽 Lưng',
  aura: '✨ Hào Quang',
};

export const COSMETIC_ITEMS: CosmeticItemDef[] = [
  // Eyewear
  { id: 'sunglasses', slot: 'eyewear', name: 'Kính Râm Ngầu Lòi', emoji: '🕶️', desc: 'Cực chất giữa trời tuyết trắng!' },
  { id: 'star_glasses', slot: 'eyewear', name: 'Kính Ngôi Sao Vàng', emoji: '⭐', desc: 'Tỏa sáng như ngôi sao đỉnh cây thông!' },
  { id: 'heart_glasses', slot: 'eyewear', name: 'Kính Trái Tim Hồng', emoji: '💖', desc: 'Đáng yêu hết nấc đêm Noel!' },
  // Head
  { id: 'crown', slot: 'head', name: 'Vương Miện Vua Tuyết', emoji: '👑', desc: 'Vương miện vàng nạm ngọc đỏ lộng lẫy!' },
  { id: 'halo', slot: 'head', name: 'Vòng Hào Quang', emoji: '😇', desc: 'Vòng sáng thiên thần lơ lửng trên đầu!' },
  { id: 'bow', slot: 'head', name: 'Nơ Đỏ Giáng Sinh', emoji: '🎀', desc: 'Chiếc nơ đỏ siêu xinh xắn!' },
  // Back
  { id: 'angel_wings', slot: 'back', name: 'Cánh Thiên Thần', emoji: '🪽', desc: 'Đôi cánh trắng vẫy nhẹ khi di chuyển!' },
  { id: 'cape', slot: 'back', name: 'Áo Choàng Hoàng Gia', emoji: '🦸', desc: 'Áo choàng đỏ viền vàng bay phấp phới!' },
  { id: 'gift_pack', slot: 'back', name: 'Túi Quà Noel', emoji: '🎒', desc: 'Chiếc túi đỏ đầy ắp quà Giáng Sinh!' },
  // Aura
  { id: 'aura_snow', slot: 'aura', name: 'Vòng Tuyết Xoay', emoji: '❄️', desc: 'Những bông tuyết băng xoay quanh người!' },
  { id: 'aura_gold', slot: 'aura', name: 'Sao Vàng Lấp Lánh', emoji: '✨', desc: 'Vòng sao vàng rực rỡ xoay quanh nhân vật!' },
  { id: 'aura_rainbow', slot: 'aura', name: 'Đèn Noel Cầu Vồng', emoji: '🌈', desc: 'Dây đèn Giáng Sinh 7 màu nhấp nháy!' },
];

export const POWERUP_TYPES: PowerUpType[] = ['mega', 'shield', 'speed', 'triple'];

export const POWERUP_LABELS: Record<PowerUpType, string> = {
  mega: '❄️ Cầu Tuyết Khổng Lồ',
  shield: '🛡️ Khiên Băng',
  speed: '⚡ Giày Trượt Tuyết',
  triple: '🎄 Ném 3 Tia',
};

export const FIREWORK_COLORS = [
  '#ff4d6d',
  '#ffd166',
  '#06d6a0',
  '#4cc9f0',
  '#c77dff',
  '#ff9f1c',
];

// 25 Easy & Fun Christmas Trivia Questions (Vietnamese)
export const CHRISTMAS_QUIZZES: QuizQuestion[] = [
  {
    id: 1,
    question: 'Ngày lễ Giáng Sinh chính thức diễn ra vào ngày nào hằng năm?',
    options: ['24 tháng 12', '25 tháng 12', '31 tháng 12', '1 tháng 1'],
    correctIndex: 1,
  },
  {
    id: 2,
    question: 'Bộ quần áo đặc trưng của Ông Già Noel có hai màu gì?',
    options: ['Xanh và Vàng', 'Đỏ và Trắng', 'Tím và Đen', 'Cam và Xanh'],
    correctIndex: 1,
  },
  {
    id: 3,
    question: 'Con vật nào kéo xe trượt tuyết cho Ông Già Noel đi phát quà?',
    options: ['Con ngựa', 'Con gấu Bắc Cực', 'Con tuần lộc', 'Con chó sói'],
    correctIndex: 2,
  },
  {
    id: 4,
    question: 'Chú tuần lộc nổi tiếng nhất của Ông Già Noel có chiếc mũi màu gì?',
    options: ['Màu đỏ', 'Màu xanh', 'Màu vàng', 'Màu tím'],
    correctIndex: 0,
  },
  {
    id: 5,
    question: 'Theo truyền thuyết, Ông Già Noel thường chui vào nhà phát quà qua đường nào?',
    options: ['Cửa chính', 'Cửa sổ', 'Ống khói', 'Cửa sau'],
    correctIndex: 2,
  },
  {
    id: 6,
    question: 'Trẻ em thường treo vật gì bên lò sưởi hoặc đầu giường để nhận quà Giáng Sinh?',
    options: ['Chiếc mũ', 'Chiếc tất (vớ)', 'Chiếc cặp', 'Đôi găng tay'],
    correctIndex: 1,
  },
  {
    id: 7,
    question: 'Loại cây nào thường được trang trí đèn và quả châu vào dịp Giáng Sinh?',
    options: ['Cây hoa đào', 'Cây hoa mai', 'Cây thông', 'Cây tre'],
    correctIndex: 2,
  },
  {
    id: 8,
    question: 'Đỉnh cao nhất của cây thông Noel thường được gắn biểu tượng gì?',
    options: ['Ngôi sao', 'Mặt trăng', 'Đám mây', 'Chiếc lá'],
    correctIndex: 0,
  },
  {
    id: 9,
    question: 'Câu cười quen thuộc của Ông Già Noel là gì?',
    options: ['Ha Ha Ha', 'Hi Hi Hi', 'Ho Ho Ho', 'He He He'],
    correctIndex: 2,
  },
  {
    id: 10,
    question: 'Trong tiếng Anh, câu chúc "Giáng Sinh vui vẻ" là gì?',
    options: ['Happy Birthday', 'Merry Christmas', 'Happy Halloween', 'Good Morning'],
    correctIndex: 1,
  },
  {
    id: 11,
    question: 'Chiếc mũi của Người Tuyết (Snowman) thường được làm từ loại củ nào?',
    options: ['Khoai tây', 'Củ cải trắng', 'Củ cà rốt', 'Củ hành'],
    correctIndex: 2,
  },
  {
    id: 12,
    question: 'Bài hát Giáng Sinh cực kỳ nổi tiếng có tên là "Jingle ..." — từ còn thiếu là gì?',
    options: ['Bells', 'Stars', 'Snow', 'Gifts'],
    correctIndex: 0,
  },
  {
    id: 13,
    question: 'Ông Già Noel sống và làm việc ở vùng đất lạnh giá nào?',
    options: ['Sa mạc Sahara', 'Bắc Cực', 'Rừng Amazon', 'Châu Úc'],
    correctIndex: 1,
  },
  {
    id: 14,
    question: 'Những trợ thủ tí hon giúp Ông Già Noel làm đồ chơi trong xưởng gọi là gì?',
    options: ['Người khổng lồ', 'Yêu tinh (Elf)', 'Hải tặc', 'Phi hành gia'],
    correctIndex: 1,
  },
  {
    id: 15,
    question: 'Cây kẹo gậy Giáng Sinh (Candy Cane) thường có hình giống chữ cái nào?',
    options: ['Chữ O', 'Chữ A', 'Chữ J', 'Chữ M'],
    correctIndex: 2,
  },
  {
    id: 16,
    question: 'Đêm trước ngày Giáng Sinh (24/12) còn được gọi là gì?',
    options: ['Đêm Giao Thừa', 'Đêm Giáng Sinh (Christmas Eve)', 'Đêm Trung Thu', 'Đêm Hội Trăng Rằm'],
    correctIndex: 1,
  },
  {
    id: 17,
    question: 'Bánh quy hình người rất nổi tiếng dịp Giáng Sinh có vị gì?',
    options: ['Vị ớt cay', 'Vị gừng (Gingerbread)', 'Vị mắm tôm', 'Vị chanh muối'],
    correctIndex: 1,
  },
  {
    id: 18,
    question: 'Trong tiếng Anh, Ông Già Noel có tên là gì?',
    options: ['Santa Claus', 'Spider-Man', 'Peter Pan', 'Robin Hood'],
    correctIndex: 0,
  },
  {
    id: 19,
    question: 'Thứ gì rơi trắng xóa từ bầu trời vào mùa đông Giáng Sinh ở xứ lạnh?',
    options: ['Cát', 'Tuyết', 'Lá vàng', 'Hoa phượng'],
    correctIndex: 1,
  },
  {
    id: 20,
    question: 'Vật trang trí hình tròn thường được treo lên cửa nhà dịp Giáng Sinh gọi là gì?',
    options: ['Vòng nguyệt quế', 'Chiếc đồng hồ', 'Cái gương', 'Khung tranh'],
    correctIndex: 0,
  },
  {
    id: 21,
    question: 'Chữ "Xmas" là cách viết tắt quen thuộc của từ nào?',
    options: ['X-Men', 'Christmas', 'Extra', 'Example'],
    correctIndex: 1,
  },
  {
    id: 22,
    question: 'Món đồ uống nóng ngọt ngào rất được yêu thích trong đêm đông Giáng Sinh là gì?',
    options: ['Nước mía đá', 'Cacao / Sô-cô-la nóng', 'Trà đá chanh', 'Nước dừa lạnh'],
    correctIndex: 1,
  },
  {
    id: 23,
    question: 'Ông Già Noel thường có bộ râu màu gì?',
    options: ['Màu đen', 'Màu nâu', 'Màu trắng', 'Màu xanh'],
    correctIndex: 2,
  },
  {
    id: 24,
    question: 'Bài hát "We Wish You a Merry Christmas" kết thúc bằng lời chúc năm mới là gì?',
    options: ['And a Happy New Year', 'And a Good Night', 'And See You Again', 'And Thank You'],
    correctIndex: 0,
  },
  {
    id: 25,
    question: 'Trò chơi ngoài trời siêu vui bằng tuyết dịp Giáng Sinh là gì?',
    options: ['Bơi biển', 'Ném tuyết & Đắp người tuyết', 'Thả diều mùa hè', 'Tắm nắng'],
    correctIndex: 1,
  },
];

export const GIFT_NUMBER_WISHES: Record<string, string> = {
  '1': 'Giáng sinh an lành, bình an ngập tràn!',
  '2': 'Chúc bạn một mùa Noel ấm áp bên người thương.',
  '3': 'Mong mọi điều tốt đẹp sẽ đến với bạn.',
  '4': 'Noel vui vẻ, năm mới như ý!',
  '5': 'Chúc bạn luôn khỏe mạnh và hạnh phúc.',
  '6': 'Mùa đông không lạnh vì luôn có người bên cạnh.',
  '7': 'Chúc bạn cười thật nhiều trong mùa Giáng sinh.',
  '8': 'Tiền vào như nước, niềm vui đầy túi!',
  '9': 'Chúc bạn công việc thuận lợi, thăng tiến vượt bậc.',
  '10': 'Giáng sinh này, mong bạn được nghỉ ngơi thật trọn vẹn.',
  '11': 'Chúc bạn bình yên giữa bộn bề cuộc sống.',
  '12': 'Mọi dự định năm mới đều thành công!',
  '13': 'Chúc bạn luôn may mắn và rạng rỡ.',
  '14': 'Noel này, bạn xứng đáng được yêu thương.',
  '15': 'Chúc bạn một mùa lễ ngọt ngào như kẹo.',
  '16': 'Gửi bạn ngàn cái ôm ấm áp ngày đông.',
  '17': 'Chúc bạn ngày nào cũng là ngày vui.',
  '18': 'Mong bạn luôn có bạn bè sẻ chia niềm vui.',
  '19': 'Chúc gia đình bạn sum vầy, đủ đầy, hạnh phúc.',
  '20': 'Ông già Noel gửi bạn thật nhiều may mắn!',
  '21': 'Chúc bạn ngủ ngon và có những giấc mơ đẹp.',
  '22': 'Sức khỏe dồi dào, tâm hồn an yên.',
  '23': 'Chúc bạn mỗi sáng thức dậy đều tràn năng lượng.',
  '24': 'Năm mới nhiều cơ hội và thành công mới.',
  '25': 'Chúc bạn gặp thật nhiều điều bất ngờ thú vị.',
  '26': 'Noel rộn ràng, tim ngập tràn yêu thương.',
  '27': 'Chúc bạn mãi trẻ trung, vui khỏe, yêu đời.',
  '28': 'Mong mọi khó khăn hóa thành bài học đẹp.',
  '29': 'Chúc bạn viên mãn, hạnh phúc mọi bề.',
  '30': 'Giáng sinh này, điều ước của bạn sẽ thành thật.',
  '31': 'Chúc bạn luôn vững vàng và tự tin.',
  '32': 'Cảm ơn bạn đã đồng hành. Noel an lành!',
  '33': 'Chúc bạn một mùa lễ lung linh như đèn Noel.',
  '34': 'Chúc bạn tìm thấy niềm vui trong điều nhỏ bé.',
  '35': 'Mong bạn luôn được bao quanh bởi yêu thương.',
  '36': 'Chúc bạn tài lộc dồi dào, sự nghiệp hanh thông.',
  '37': 'Ấm áp, bình yên và đầy tiếng cười nhé!',
  '38': 'Chúc bạn một năm mới rực rỡ hơn năm cũ.',
  '39': 'Merry Christmas! Chúc bạn thật nhiều niềm vui.',
  '40': 'Chúc bạn luôn là phiên bản hạnh phúc nhất của mình.',
};

export const VALID_GIFT_NUMBERS: string[] = Array.from({ length: 40 }, (_, i) => String(i + 1));

export const CHRISTMAS_WISHES: string[] = Object.values(GIFT_NUMBER_WISHES);
