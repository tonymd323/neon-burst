import type { HeroId } from '../game/types';
import { traceSvgPath } from './vector';

type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
export type HeroMood = 'idle' | 'focus' | 'proud' | 'hurt' | 'power' | 'victory';
export interface HeroPortraitOptions {
  mood?: HeroMood;
  time?: number;
  lookX?: number;
  lookY?: number;
  closeUp?: boolean;
  reduced?: boolean;
  signature?: boolean;
}

const ink = '#221832',
  paper = '#fffaf0',
  sun = '#ffd440';
const palettes: Record<HeroId, [string, string, string, string, string]> = {
  // Hair highlight, midtone, shadow, rim, iris
  inkling_ace: ['#c9ff8b', '#4bdeb5', '#147993', '#d6ff2b', '#058ad3'],
  octo_punk: ['#ffabc6', '#ff3685', '#992069', '#ffef51', '#ea2b79'],
  reef_tech: ['#b8feff', '#43c5ff', '#3953bd', '#2dfce0', '#0877e4'],
  gold_captain: ['#fff793', '#ffa72e', '#bc4a32', '#ffd642', '#b34c1c'],
  abyss_valkyrie: ['#e3caff', '#a875ff', '#4c329a', '#7bfff7', '#7733e9'],
  inferno_reaper: ['#ffb13a', '#ff542c', '#bc1751', '#ffbd36', '#f54a21'],
};

// Everything is drawn on a transparent 192-unit stage. Static path data is
// parsed only once. Eyes, fingers and accessories stay on independent layers.
class Portrait {
  readonly glint: string;
  readonly mid: string;
  readonly low: string;
  readonly accent: string;
  readonly iris: string;
  readonly hair: Paint;
  readonly skin: Paint;
  readonly skinLight: string;
  readonly shade: string;
  readonly charge: boolean;
  readonly happy: boolean;
  readonly hurt: boolean;
  readonly fierce: boolean;
  readonly motion: number;

  constructor(
    readonly c: Ctx,
    readonly id: HeroId,
    readonly mood: HeroMood,
    readonly t: number,
    readonly reduced: boolean,
    readonly signature: boolean,
  ) {
    [this.glint, this.mid, this.low, this.accent, this.iris] = palettes[id];
    this.hair = this.fade(40, 24, 124, 126, this.glint, this.mid, this.low);
    this.charge = mood === 'power';
    this.happy = mood === 'proud' || mood === 'victory';
    this.hurt = mood === 'hurt';
    this.fierce = mood === 'focus' || this.charge;
    this.motion = reduced ? 0 : Math.sin(t * 3.4);
    this.skinLight = id === 'inferno_reaper' ? '#ffb17a' : id === 'gold_captain' ? '#ffd7ad' : '#ffe2cb';
    this.shade = id === 'inferno_reaper' ? '#d95845' : '#f79993';
    this.skin = this.fade(67, 76, 94, 135, this.skinLight, this.skinLight, this.shade);
  }

  fade(x: number, y: number, a: number, b: number, start: string, mid: string, end: string) {
    const g = this.c.createLinearGradient(x, y, a, b);
    g.addColorStop(0, start);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, end);
    return g;
  }

  paint(color: Paint | null, width: number, edge: string) {
    const c = this.c;
    if (color) {
      c.fillStyle = color;
      c.fill();
    }
    if (width > 0) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke();
    }
  }

  path(d: string, fill: Paint | null, w = 3.4, edge = ink) {
    traceSvgPath(this.c, d);
    this.paint(fill, w, edge);
  }

  line(d: string, color: string, w = 2.4) {
    this.path(d, null, w, color);
  }

  dot(x: number, y: number, r: number, fill: Paint, width = 0, edge = ink) {
    const c = this.c;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    this.paint(fill, width, edge);
  }

  spark(x: number, y: number, r: number, color: string, w = 0) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.scale(r / 10, r / 10);
    this.path('M0 -12Q1 -2 10 0Q1 2 0 12Q-1 2 -10 0Q-1 -2 0 -12Z', color, w);
    c.restore();
  }

  star(x: number, y: number, r: number, color: string) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.scale(r / 10, r / 10);
    this.path('M0 -10L3 -4L10 -3L5 2L6 9L0 6L-8 9L-6 2L-11 -4L-3 -4Z', color, 2.2);
    this.line('M-2 -3L0 -6L2 -3', paper, 1.6);
    c.restore();
  }

  // Negative local x always points towards the portrait's outside edge.
  pair(draw: (left: boolean) => void) {
    for (const sign of [1, -1]) {
      this.c.save();
      if (sign < 0) {
        this.c.translate(192, 0);
        this.c.scale(-1, 1);
      }
      draw(sign > 0);
      this.c.restore();
    }
  }

  backHair() {
    const [h, l, m] = [this.hair, this.low, this.mid];
    switch (this.id) {
      case 'inkling_ace':
        this.path('M63 49Q16 62 29 109Q32 124 14 132Q40 159 59 124L77 91Z', h);
        this.path('M123 43Q175 58 163 100Q154 122 180 119Q161 153 138 135L116 92Z', h);
        this.path('M34 103Q32 126 22 131Q57 132 45 88M158 87Q147 121 170 123Q154 139 136 123', l, 0);
        this.line('M32 97Q30 76 43 69M151 68Q160 74 160 88', this.glint, 3.4);
        this.dot(38, 131, 3.6, this.glint);
        this.dot(153, 125, 4.2, this.glint);
        break;
      case 'octo_punk':
        this.pair((left) => {
          this.path('M73 60C44 24 4 55 15 91C23 117 7 130 8 129C27 158 58 140 48 111Q37 90 66 91Z', h);
          this.path(
            'M29 67Q14 81 26 101C34 129 17 133 17 133Q34 144 41 129Q49 118 35 104Q24 83 29 67Z',
            l,
            0,
          );
          this.line('M18 83Q16 68 30 58', this.glint, 4.6);
          this.dot(34, 120, left ? 6 : 5, '#ffa4d1', 1.8);
          this.dot(27, 132, 3, '#ff97c5');
          this.path('M38 56L47 46L62 63L52 70Z', sun, 2.5);
        });
        break;
      case 'reef_tech':
        this.pair((left) => {
          this.path(
            left
              ? 'M61 72Q8 65 24 124L19 151Q54 142 53 117L72 117Z'
              : 'M61 72Q11 60 22 111L9 130Q43 140 54 105L70 103Z',
            h,
          );
          this.path('M36 87L25 115L33 110L27 133Q51 119 51 87Z', l, 0);
          this.line('M26 99Q24 92 33 82', this.glint, 3.3);
        });
        break;
      case 'gold_captain':
        this.path(
          'M39 63Q24 75 38 107Q42 136 14 137Q29 156 62 144L59 155L89 129L130 151Q173 153 167 116L181 119Q152 98 154 65Q119 25 39 63Z',
          h,
        );
        this.path('M46 107Q56 129 27 138Q53 141 69 130H127Q162 146 163 126Q144 127 145 107Z', l, 0);
        this.line('M36 80Q29 93 36 99M151 81Q149 108 164 109', this.glint, 4);
        break;
      case 'abyss_valkyrie':
        this.path(
          'M71 26Q32 32 38 87Q39 128 10 125Q17 147 46 140Q34 169 13 155C32 197 119 183 136 147Q162 170 183 137Q162 144 161 116L182 109Q154 107 152 66Q148 21 108 22Z',
          h,
        );
        this.path('M50 76Q73 149 25 163Q69 179 93 131L136 133Q156 155 174 142Q150 145 150 89Z', l, 0);
        this.line('M44 111Q40 135 22 131M139 118Q164 175 179 142', this.accent, 3);
        this.dot(148, 126, 6, m);
        this.spark(29, 137, 7, paper);
        break;
      case 'inferno_reaper':
        this.path(
          'M54 46Q28 56 28 95L14 89L30 117L17 114L45 139L65 133L75 147L135 133L160 139L154 122L179 112L166 107L181 86L162 91L159 55Z',
          h,
        );
        this.path('M35 97L44 116L30 112L47 130L61 128L144 128L153 133L148 117L167 113L155 105L161 92Z', l, 0);
    }
  }

  jacket() {
    const c = this.c;
    this.path('M80 111L78 138L53 149L96 179L139 146L115 137L113 113Z', this.skin);
    this.path('M80 128L81 137L99 145L114 134L112 115Z', this.shade, 0);
    switch (this.id) {
      case 'inkling_ace':
        this.path(
          'M17 197Q20 153 55 146L42 122L72 125L95 158L125 123Q172 110 148 149Q170 155 175 199Z',
          paper,
          4,
        );
        this.path('M42 151L66 170L73 199H32L34 171ZM119 163L147 144L162 161L154 197H112Z', '#8cd5d0', 0);
        this.path('M43 132Q74 138 96 167Q116 145 143 129L135 152L110 172L93 164L78 175L51 150Z', ink, 2);
        this.path('M61 147L83 164L77 171L54 153ZM109 165L135 145L131 155L112 173Z', this.accent, 0);
        this.line('M69 155L75 182M122 156L115 178', ink, 3.5);
        this.star(95, 182, 9, sun);
        break;
      case 'octo_punk':
        this.path('M11 199L22 165Q31 144 69 136L93 163L119 138L153 148L174 169L182 202Z', '#30234a', 4);
        this.path('M68 143Q95 164 120 144L118 200H69Z', paper, 2.2);
        this.path('M95 167C83 148 66 170 95 187C120 168 111 150 95 167Z', this.mid, 2.4);
        this.path(
          'M45 144L56 118L70 119L81 177L46 159L62 154ZM143 128L121 119L111 181L148 162L137 153L160 150Z',
          '#b069e3',
        );
        this.line('M52 131L65 146M144 149L136 147', this.glint, 3.6);
        this.dot(67, 159, 3, sun, 1);
        this.dot(130, 161, 3, sun, 1);
        break;
      case 'reef_tech':
        this.path('M22 202L24 166L42 145L64 141L69 124H122L133 144Q179 149 174 202Z', '#26456a', 4);
        this.path('M45 149L60 130L86 160V199H28L30 169ZM152 145L127 128L104 160V200H177L170 164Z', '#f1fcff');
        this.path('M45 149L63 135L85 159L63 163ZM105 161L132 134L147 146L132 162Z', this.mid, 2);
        this.line('M94 173V188M96 158V165M46 176H69M147 176H122', this.accent, 4);
        this.dot(96, 151, 8, sun, 2.5);
        this.dot(96, 151, 3, ink);
        break;
      case 'gold_captain':
        this.path('M8 199L28 146L68 135L96 148L126 137L159 147L185 200Z', '#203967', 4);
        this.path('M66 136L96 146L127 137L115 169L98 155L83 173Z', paper, 3);
        this.path('M97 151L107 159L102 166L113 195H84L90 165L86 159Z', '#ff4250', 2);
        this.pair(() => {
          this.path('M31 151L65 129L87 193L49 166L61 163Z', '#44629c', 3);
          this.line('M45 146L56 157L73 156', sun, 3);
          this.path('M18 157Q22 139 52 142L57 154L19 167Z', sun, 3);
          this.line('M27 156L44 150', paper, 2.3);
          this.dot(62, 182, 4, sun, 2);
        });
        break;
      case 'abyss_valkyrie':
        this.path('M26 196Q24 145 73 140L79 126H114L120 139Q173 147 164 197Z', '#452271');
        this.path('M37 144L15 139L36 176L32 185L81 203L82 172Z', this.hair);
        this.path('M150 145L179 132L162 164L174 167L117 198L114 166Z', this.hair);
        this.path('M62 137L80 139L98 158L115 139L138 137L95 174Z', paper);
        this.path('M96 150L108 166L96 188L84 166Z', this.accent);
        this.path('M96 154V178L103 166Z', this.low, 0);
        this.line('M20 146L65 176M166 145L135 166', this.accent, 2.8);
        break;
      case 'inferno_reaper':
        this.path('M5 204L22 153L60 135L100 157L142 129L173 164L183 198Z', '#2a1f3d', 4);
        this.path('M57 142Q84 157 121 142L111 195H74Z', paper, 3);
        this.path('M26 139L59 119L82 176L36 154L53 153ZM109 118L151 115L159 136L110 172L118 146Z', this.mid);
        this.path('M134 139Q128 137 128 129L119 144L125 141L117 160L154 134L147 135L150 128Z', sun, 0);
        this.line('M30 168L52 180L48 169L64 183M119 181L132 173L131 181L149 166', this.mid, 4);
        c.save();
        c.translate(97, 170);
        c.rotate(-0.25);
        this.star(0, 6, 11, '#ff6823');
        c.restore();
    }
  }

  face(lookX: number, lookY: number) {
    const c = this.c;
    this.pair(() => {
      this.path('M53 89Q32 74 39 101Q45 114 56 106Z', this.skin, 3);
      this.line('M45 95Q47 94 48 101', this.shade, 3);
    });
    const face = {
      inkling_ace:
        'M48 82C49 61 76 48 99 49Q145 54 144 91L142 108Q141 127 101 137Q78 139 57 119Q49 109 48 82Z',
      octo_punk: 'M49 79Q84 34 142 68L141 103Q139 127 98 137Q54 129 50 107Z',
      reef_tech: 'M49 69Q96 37 142 67L144 100Q147 131 96 136Q50 132 48 106Z',
      gold_captain: 'M48 79Q88 40 142 70L143 97Q144 119 130 127L106 138H91L60 124Q48 116 48 79Z',
      abyss_valkyrie: 'M50 73Q74 38 145 66L141 105Q139 124 97 139Q52 124 52 105Z',
      inferno_reaper: 'M48 67Q92 44 143 69L142 108L132 124L101 137L78 134L52 115Z',
    };
    this.path(face[this.id], this.skin, 3.5);
    this.path('M54 87Q69 89 82 76L76 86L87 82L93 87L113 75L138 85L138 68L61 61Z', this.shade, 0);
    this.pair(() => {
      this.path('M54 106Q64 103 69 109Q69 116 59 113Z', '#ff8f8b', 0);
      this.line('M59 107L57 111M63 107L61 111M67 108L65 111', '#df6861', 1.2);
    });
    this.path('M94 106L91 109L96 110Z', this.shade, 0);
    const blink = !this.reduced && (this.t + this.iris.charCodeAt(3) * 0.2) % 4.4 < 0.115;
    this.pair((left) => {
      c.translate(73, 95);
      const bold = this.id === 'gold_captain' || this.id === 'inferno_reaper';
      const slit = this.id === 'abyss_valkyrie' || this.id === 'octo_punk';
      const wink = this.mood === 'victory' || (
        this.mood === 'proud' && left && (this.id === 'inkling_ace' || this.id === 'octo_punk')
      );
      const fierce = this.fierce || (bold && !this.happy);
      c.rotate(this.hurt ? -0.17 : fierce ? 0.22 : slit ? 0.08 : 0);
      this.line(this.hurt ? 'M-11 -16Q0 -14 10 -21' : 'M-11 -15Q-5 -20 9 -16', ink, bold ? 3.9 : 2.8);
      if (wink || blink || this.hurt) {
        this.line(this.hurt ? 'M-8 -7L5 1L-10 4' : wink ? 'M-13 3Q-2 -9 9 2' : 'M-13 0Q-4 8 10 1', ink, 4);
        return;
      }
      c.scale(1, fierce ? 0.79 : slit ? 0.89 : 1);
      const rim = 'M-13 -7Q-4 -16 6 -9Q12 -6 11 7Q3 15 -9 9Q-14 3 -13 -7Z';
      this.path(rim, '#fffbef', 0);
      c.save();
      traceSvgPath(c, rim);
      c.clip();
      c.translate((left ? 1 : -1) * lookX * 3, lookY * 3);
      this.dot(0, -1, 10.4, ink);
      this.dot(0, 0, 8.8, this.iris);
      this.path('M-8 3Q0 9 8 2Q5 12 -3 9Z', this.glint, 0);
      this.dot(0, -2, 5.6, ink);
      if (this.charge) this.spark(0, 0, 8, paper);
      else {
        this.dot(left ? -3 : 3, -5, 3.2, '#ffffff');
        this.dot(left ? 4 : -4, 3, 1.7, '#ffffff');
      }
      c.restore();
      this.path('M-12 2Q-18 -5 -19 -13L-13 -11Q-3 -18 6 -11Q12 -8 12 2L9 -2Q4 -12 -11 -7Z', ink, 0);
      if (slit) this.path('M-12 0L-20 -6L-12 -6Z', ink, 0);
      this.line('M-5 11L0 12', this.low, 1.6);
    });
    if (this.hurt) this.line('M86 122Q94 113 104 122', ink, 2.8);
    else if (this.fierce && this.mood !== 'power') this.line('M88 117Q97 120 105 115', ink, 2.8);
    else if (this.happy || this.charge) {
      this.path('M80 114Q95 117 112 112Q108 130 96 130Q85 130 80 114Z', '#712945', 2.4);
      this.path('M83 115Q96 118 109 114L105 119H86Z', paper, 0);
      this.path('M89 125Q96 119 104 125Q98 132 89 125Z', '#ff7680', 0);
    } else if (this.id === 'inferno_reaper' || this.id === 'octo_punk') {
      this.path('M85 117Q96 120 111 113Q107 129 85 117Z', paper, 2.4);
    } else if (this.id === 'reef_tech') this.line('M87 116Q91 123 96 117Q102 123 105 116', ink, 2.4);
    else this.line('M86 116Q95 124 106 115', ink, 2.5);
    if (this.id === 'inkling_ace') {
      this.dot(127, 109, 1.7, ink);
      this.dot(134, 107, 1.4, ink);
      this.dot(131, 112, 1.2, ink);
    }
    if (this.id === 'abyss_valkyrie') this.spark(60, 110, 5, this.low);
    if (this.id === 'octo_punk')
      this.path('M128 110Q126 105 123 109Q121 112 128 116Q136 111 132 108Q130 107 128 110Z', '#dc1f6c', 0);
    if (this.id === 'inferno_reaper') this.line('M55 110L71 104M59 115L68 111', '#fff284', 3.2);
  }

  headgear() {
    const [h, m, l, g] = [this.hair, this.mid, this.low, this.glint];
    const c = this.c;
    switch (this.id) {
      case 'inkling_ace':
        this.path(
          'M41 86Q31 35 72 29Q134 9 151 58L154 101L146 93L137 108L132 70L119 79L124 64Q96 86 79 78L85 68Q75 79 57 78L52 101Z',
          h,
        );
        this.path('M138 47L146 82L141 79L139 97L151 84L147 55Z', l, 0);
        this.line('M48 69Q58 57 77 57M83 59L95 56', g, 4.4);
        this.line('M104 64L91 71M63 72L77 65', l, 2.3);
        this.path('M32 62C9 60 22 26 61 15Q123 -5 145 38Q108 35 32 62Z', '#513b87', 4);
        this.path('M25 54C31 25 66 16 94 16Q53 27 47 51Z', '#9278db', 0);
        this.path('M31 62Q88 25 144 36L148 46Q86 41 36 71Z', '#332459');
        this.line('M42 62L54 57M61 54L68 52M76 49L82 47M88 46L97 44M103 43L117 42', '#c7ff56', 2.1);
        this.dot(55, 37, 12.5, sun, 2.8);
        this.dot(51, 35, 1.5, ink);
        this.dot(58, 32, 1.5, ink);
        this.line('M51 40Q57 46 62 36', ink, 2);
        this.star(137, 63, 14, sun);
        break;
      case 'octo_punk':
        this.path(
          'M43 88C27 47 59 17 89 26Q155 7 151 89L144 109L136 77L126 83L113 68L107 80L82 79L80 67L69 80L55 77L49 102Z',
          h,
        );
        this.line('M53 66L70 62M75 61L81 60M98 57L114 56', g, 5);
        this.line('M98 64L99 70M143 69L143 77', l, 2);
        c.save();
        c.translate(94, 35);
        c.rotate(-0.14);
        this.path(
          'M-53 -17Q-36 -24 -6 -17L0 -13L6 -17Q36 -21 55 -14L52 11Q44 24 17 17Q10 14 4 1Q-3 -4 -7 6Q-15 26 -44 15L-51 8Z',
          '#31164a',
          3,
        );
        this.path('M-47 -12L-8 -10Q-17 17 -39 11Q-47 8 -47 -12Z', sun, 0);
        this.path('M9 -10L48 -9Q48 16 25 12Q12 8 9 -10Z', '#44fcff', 0);
        this.line('M-30 -9L-42 4M-20 -7L-35 9M33 -7L20 7M43 -6L29 9', paper, 4);
        c.restore();
        this.star(32, 72, 10, this.accent);
        this.dot(150, 102, 6, sun, 2);
        break;
      case 'reef_tech':
        this.path(
          'M41 93Q31 27 94 27Q155 20 151 88L146 104L136 78L124 79L122 69L114 79L87 77L80 68L79 78L56 76L49 100Z',
          h,
        );
        this.line('M62 62L71 61M79 59L98 58M111 59L130 61', g, 4.6);
        this.line('M52 65L63 70M56 60L68 66', sun, 2.5);
        this.path('M37 78C20 -1 160 -5 156 79L147 80C144 13 48 13 46 79Z', '#343269');
        this.pair(() => {
          this.path('M44 54L38 11Q59 14 75 33Z', '#484079');
          this.path('M48 41L45 21L64 31Z', this.accent, 1.8);
          this.path('M48 78L44 106Q29 116 25 99V79Q34 65 48 78Z', l);
          this.path('M38 80L37 104Q29 109 29 95V81Z', this.charge ? paper : this.accent, 0);
          this.line('M42 81V93', g, 2.2);
        });
        this.line('M153 104Q149 122 122 117', ink, 4);
        this.dot(122, 117, 5, this.accent, 2.7);
        break;
      case 'gold_captain':
        this.path(
          'M38 97L34 50Q96 10 151 48L159 95L143 82L151 109L132 96L131 74Q114 85 92 74L104 69Q85 83 67 78L73 72L56 82L48 104Z',
          h,
        );
        this.line('M49 76L61 71M141 72L145 76', g, 4);
        this.path('M36 56C-2 17 46 5 88 13C138 -5 200 23 151 58L99 58Z', paper, 4.5);
        this.path('M130 17Q169 20 164 34L150 48L113 50Z', '#edcca6', 0);
        this.path('M40 41Q109 30 157 45L149 60L37 54Z', '#213666', 3.2);
        this.path('M37 53Q96 44 152 56Q127 77 66 64L40 61Z', '#37336c');
        this.line('M52 56Q96 67 137 57', sun, 3.4);
        this.path('M68 24L92 14L119 23L108 49L93 56L75 47Z', sun, 3);
        this.dot(93, 27, 4, ink);
        this.line('M93 29V46M86 33H100M82 38Q93 53 105 38', ink, 3);
        this.dot(44, 108, 5, sun, 2.1);
        this.dot(148, 108, 5, sun, 2.1);
        break;
      case 'abyss_valkyrie':
        this.path(
          'M38 79Q35 36 90 27Q148 15 155 82L143 134L134 102L126 66Q109 79 83 88L92 76Q67 84 58 76L53 125Q38 117 38 79Z',
          h,
        );
        this.path(
          'M48 113L46 73Q50 45 88 40L75 46Q49 64 48 113ZM97 72C111 70 132 54 125 43Q145 56 97 72Z',
          l,
          0,
        );
        this.line('M52 63L60 56M65 54L77 48M90 59L108 54', g, 4.2);
        this.pair(() => {
          this.path('M59 51Q21 53 13 23L39 32L37 21L62 36Z', paper, 3.2);
          this.path('M55 45L23 31L42 48Z', this.accent, 0);
          this.path('M41 56L49 72L40 94L33 71Z', this.accent, 2.8);
          this.path('M40 65L41 88L36 71Z', l, 0);
          this.spark(48, 104, 6, paper);
        });
        c.save();
        c.translate(96, 18 + this.motion * 2);
        c.rotate(-0.09);
        const halo = 'M-40 0C-40 -12 40 -12 40 0C40 11 -40 11 -40 0Z';
        this.line(halo, ink, 7.8);
        this.line(halo, sun, 4.4);
        this.line('M-25 -6Q0 -10 20 -7', paper, 2.4);
        this.spark(30, 4, 9, paper, 1);
        c.restore();
        break;
      case 'inferno_reaper':
        this.path(
          'M31 85L24 54L45 58L28 37L90 25Q129 16 161 65L149 65L158 88L146 85L139 99L129 70L118 81L118 65L86 84L91 69L63 83L68 70L49 93L46 81Z',
          h,
        );
        this.path('M57 61L92 55L72 69L78 60L58 73Z', g, 0);
        this.line('M126 55L140 70M113 57L121 55', g, 3.8);
        this.path('M41 44C42 -1 124 -7 147 48L179 69Q173 80 150 70L133 52Z', '#302450', 4);
        this.path('M36 45Q86 37 148 55L145 65Q89 49 35 55Z', '#613668', 2.8);
        this.path('M78 43Q75 24 93 24Q108 24 110 45Z', m, 2.6);
        this.path('M74 42L116 45L115 56L74 53Z', sun, 3);
        for (let i = 0; i < 4; i++) this.dot(81 + 9 * i, 47 + i, 1.7, ink);
        this.path('M48 34L55 10L59 20L69 8Q73 35 57 36Z', this.mid, 2.5);
        this.path('M54 33L61 21L63 33Z', sun, 0);
        this.line('M150 61L170 72', sun, 2.4);
        break;
    }
  }

  gesture() {
    const c = this.c;
    c.save();
    const lift =
      (this.mood === 'victory' ? 20 : this.happy ? 8 : this.charge ? 12 : this.hurt ? -6 : 0) +
      1.8 * this.motion;
    c.translate(0, -lift);
    if (this.id === 'inkling_ace') {
      // Victory sign, front two fingers separate from the curled glove.
      this.path(
        'M124 190L130 152L116 126Q112 115 120 113Q126 111 137 136L144 115C148 102 160 109 156 121L148 139Q165 141 158 159L149 181Z',
        this.skin,
      );
      this.path('M128 160C115 141 117 135 126 137L142 146Q150 154 139 156L132 153', this.skinLight, 3);
      this.path('M157 146Q158 134 146 139L141 146Q141 157 151 153Z', this.skinLight, 2);
      this.path('M122 157Q142 168 159 154L168 211H114Z', paper);
      this.path('M121 164Q137 174 159 161L160 174Q140 185 119 174Z', this.accent, 2.4);
    } else {
      if (this.id === 'octo_punk' && this.happy) {
        const skin = this.skin;
        this.path('M30 194L38 141L36 111Q36 104 43 103L51 112L60 100L67 98Q73 100 70 106L62 119L69 114Q75 114 73 120L64 136L57 149L61 197Z', skin);
        this.path('M32 146L58 150L65 199H23Z', this.low);
        this.line('M37 152L55 156', this.accent, 3.7);
        c.restore();
        return;
      }
      if (this.id === 'octo_punk' || this.id === 'gold_captain') {
        c.translate(192, 0);
        c.scale(-1, 1);
      }
      c.translate(150, 153);
      c.rotate(this.happy ? 0.19 : -0.08);
      if (this.signature && this.id === 'gold_captain') c.translate(10, -18);
      if (this.signature && this.id === 'inferno_reaper') c.rotate(-0.28 + 0.18 * this.motion);
      switch (this.id) {
        case 'octo_punk':
          this.path('M-5 11L-8 -35L-1 -40L5 8Z', this.mid, 3);
          this.star(-4, -36, 23, sun);
          this.spark(-3, -37, 8, paper);
          break;
        case 'reef_tech':
          if (this.signature) {
            this.dot(0, -25, 17, '#365685', 3.3);
            this.dot(0, -25, 11, this.accent, 2.8);
            c.save();
            c.translate(0, -25);
            c.rotate(0.55 + this.motion * 0.55);
            this.line('M0 -8V-3', paper, 3.8);
            c.restore();
            break;
          }
          this.path('M-6 15L-5 -19Q-23 -34 -8 -46L-5 -32L4 -33L9 -46Q23 -28 6 -19L6 14Z', sun);
          this.path('M-1 -19H3V3H-1Z', '#bb6837', 0);
          break;
        case 'gold_captain':
          this.dot(2, -20, 21, sun, 3.5);
          this.dot(2, -20, 15, '#ef8733', 2.5);
          this.star(2, -19, 11, sun);
          this.line('M-14 -29L-8 -35M17 -12L11 -5', paper, 3);
          break;
        case 'abyss_valkyrie':
          this.dot(-1, -24, 20, this.accent, 3.2);
          this.dot(0, -24, 17, this.mid);
          this.path('M-18 -22L-5 -13L3 -29L11 -24L20 -31Q15 -4 -9 -8Z', this.low, 0);
          this.spark(-4, -25, 11, paper);
          this.spark(12, -38, 8, sun);
          break;
        case 'inferno_reaper':
          this.path('M-17 18V-26L-8 -35V-47H8V-35L17 -26V18Z', paper);
          this.path('M-16 -23H16V18H-16Z', this.mid, 2);
          this.path('M-7 -46H7V-37H-7Z', sun, 2);
          this.line('M-9 -15L4 -21L-4 -10L9 -17', sun, 3.7);
          break;
      }
      this.path(
        'M-17 24L-24 4Q-29 -15 -20 -13Q-17 -13 -11 -3Q-2 -10 8 -6Q23 -10 17 9L11 26Z',
        this.skin,
        3.2,
      );
      this.line('M-11 -1L-10 8M-2 -5L-1 5M7 -4L6 4', ink, 2.5);
      this.path('M-23 14L-9 18L20 11L26 58H-32Z', this.low, 3.8);
      this.path('M-22 14L-9 18L20 11L21 23L-10 31L-22 26Z', this.accent, 2.7);
    }
    c.restore();
  }

  signatureMarks() {
    const c = this.c;
    c.save();
    c.translate(0, 2 * this.motion);
    switch (this.id) {
      case 'inkling_ace':
        this.spark(39, 55, 10, this.accent, 1.8);
        this.spark(146, 111, 8, sun, 1.8);
        this.dot(31, 71, 3.4, this.accent, 1.8);
        break;
      case 'octo_punk':
        this.spark(144, 97, 14, sun, 1.8);
        this.line('M129 83L134 88M152 82L148 88', paper, 3.2);
        break;
      case 'reef_tech':
        for (let i = 0; i < 3; i++) {
          const lit = this.reduced || i <= Math.round(this.motion + 1);
          this.dot(37 + 4 * i, 74 - 7 * i, 4, lit ? this.accent : this.low, 1.8);
          this.dot(154 - 4 * i, 74 - 7 * i, 4, lit ? this.accent : this.low, 1.8);
        }
        break;
      case 'gold_captain':
        this.path('M39 94L55 89L71 94V107Q69 119 55 127Q41 119 39 107Z', '#744228', 3.8);
        this.line('M44 98L55 94L65 98V106Q62 117 55 121Q47 115 44 106Z', sun, 3.7);
        break;
      case 'abyss_valkyrie':
        this.line('M28 119Q53 134 87 115Q123 94 153 106', ink, 9);
        this.line('M28 119Q53 134 87 115Q123 94 153 106', this.accent, 5.4);
        this.line('M69 131Q106 106 139 115L158 126', this.glint, 3.4);
        break;
      case 'inferno_reaper':
        this.path('M137 112L150 84L151 98L165 90L156 116Z', this.mid, 2.7);
        this.path('M144 111L151 103L153 107L159 101L154 113Z', sun, 0);
        this.spark(132, 106, 5, paper);
        break;
    }
    c.restore();
  }

  draw(lookX: number, lookY: number, closeUp: boolean) {
    const c = this.c;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (this.charge) {
      this.path(
        'M4 182L18 137L4 139L29 111L5 70L50 76L32 27L92 58L165 9L150 60L188 39L169 117L191 114L172 190Z',
        this.accent,
        3,
      );
      this.path('M40 157L12 95L50 112L39 52L115 73L165 34L152 116L181 98L158 158Z', paper, 0);
    }
    const tilt =
      (this.hurt
        ? 0.17
        : this.mood === 'victory'
          ? 0.06
          : this.happy
            ? -0.1
            : this.id === 'inkling_ace'
              ? -0.066
              : this.id === 'octo_punk'
                ? 0.076
                : this.fierce
                  ? 0.024
                  : 0) +
      lookX * 0.047;
    const pose = () => {
      c.translate(96, 94 + (this.fierce ? 2 : this.hurt ? -3 : 0) + this.motion * 1.3);
      c.rotate(tilt);
      c.translate(-96, -94);
    };
    c.save();
    pose();
    this.backHair();
    c.restore();
    this.jacket();
    c.save();
    pose();
    this.face(lookX, lookY);
    this.headgear();
    c.restore();
    if (!closeUp) this.gesture();
    if (this.signature) this.signatureMarks();
    else if (this.happy || this.charge) {
      this.spark(18, 41, 10, this.accent, 1.9);
      this.spark(171, 78, 11, paper, 1.8);
      this.spark(161, 24, 7, sun, 1.7);
    } else if (this.hurt) {
      this.path('M154 55Q167 63 159 74Q143 78 154 55Z', '#8de9ff', 2.5);
    }
  }
}

function paintHero(
  c: Ctx,
  id: HeroId,
  mood: HeroMood,
  time: number,
  lookX: number,
  lookY: number,
  close: boolean,
  reduced: boolean,
  signature: boolean,
) {
  c.save();
  c.beginPath();
  c.rect(0, 0, 192, 192);
  c.clip();
  if (close) {
    c.translate(96, 96);
    c.scale(1.32, 1.32);
    c.translate(-96, -82);
  }
  new Portrait(c, id, mood, time, reduced, signature).draw(lookX, lookY, close);
  c.restore();
}

// Bound work in the always-visible HUD. A cached pose is refreshed only on
// expression/gaze changes or at 8 fps, independently of the physics timestep.
type CachedPortrait = {
  canvas: HTMLCanvasElement;
  frame: number;
  mood: HeroMood;
  dx: number;
  dy: number;
  reduced: boolean;
  signature: boolean;
};
const cache = new Map<string, CachedPortrait>();
function sample(
  id: HeroId,
  close: boolean,
  mood: HeroMood,
  time: number,
  dx: number,
  dy: number,
  reduced: boolean,
  signature: boolean,
) {
  const key = id + (close ? '@face' : '@bust');
  let entry = cache.get(key);
  const frame = reduced ? 0 : Math.floor(time * 8);
  if (!entry) {
    const wx = (globalThis as { wx?: { createCanvas?: () => HTMLCanvasElement } }).wx;
    if (!wx?.createCanvas) return;
    const canvas = wx.createCanvas();
    canvas.width = canvas.height = close ? 128 : 288;
    entry = { canvas, frame: NaN, mood, dx, dy, reduced, signature };
    cache.set(key, entry);
  }
  if (
    entry.frame !== frame ||
    entry.mood !== mood ||
    entry.dx !== dx ||
    entry.dy !== dy ||
    entry.reduced !== reduced ||
    entry.signature !== signature
  ) {
    const c = entry.canvas.getContext('2d');
    if (!c) return;
    const scale = entry.canvas.width / 192;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, 192, 192);
    paintHero(c, id, mood, frame / 8, dx, dy, close, reduced, signature);
    entry.frame = frame;
    entry.mood = mood;
    entry.dx = dx;
    entry.dy = dy;
    entry.reduced = reduced;
    entry.signature = signature;
  }
  return entry.canvas;
}

const gaze = (v = 0) => Math.round(Math.max(-1, Math.min(1, v)) * 5) / 5;

export function drawHeroPortrait(
  c: Ctx,
  id: HeroId,
  x: number,
  y: number,
  size: number,
  options: HeroPortraitOptions = {},
) {
  if (!(size > 0)) return;
  const { mood = 'idle', time = 0, lookX, lookY, closeUp = size <= 56, reduced = false, signature = false } = options;
  const dx = gaze(lookX),
    dy = gaze(lookY);
  const canvas = sample(id, closeUp, mood, time, dx, dy, reduced, signature);
  if (canvas) {
    c.drawImage(canvas, x, y, size, size);
    return;
  }
  c.save();
  c.translate(x, y);
  c.scale(size / 192, size / 192);
  paintHero(c, id, mood, time, dx, dy, closeUp, reduced, signature);
  c.restore();
}
