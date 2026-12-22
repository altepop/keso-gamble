// Mリーグ競技・シーズン規定（年度別バージョン）。コードへの直書きを避け、ここで管理する。
// status: 'confirmed' = 公式/報道で確認, 'unverified' = 一次資料未照合の暫定値（UIとdocsで明示）
export const RULES_2026_27 = {
  seasonVersion: '2026-27',
  checkedAt: '2026-10-14',
  game: {
    format: 'tonnan', // 東南戦
    startPoints: 25000,
    returnPoints: 30000,
    uma: [50, 10, -10, -30],
    tieSplitsUma: true, // 同点は順位点を分け合う
    redFives: 3,
    tobi: false,
    doubleRon: false, // 頭ハネ
    abortiveDraws: false, // 途中流局なし
    allLastAgariYame: false, // オーラスのアガリやめ・テンパイやめなし
    kiriageMangan: true,
    nagashiMangan: false,
    ippatsu: true, uraDora: true, kanDora: true,
    honbaValue: 300,
    notenPenaltyTotal: 3000,
    leftoverKyotakuToTop: true, // 終局時の供託はトップ取り（同点は均等割り・端数は起家に近い席）
    tieRemainderToDealerSide: true, // 同点の順位点の端数は起家に近い席が大きい方
    kazoeYakuman: false, // 役満以外は三倍満が上限
    yakumanStacking: true, // 役満の複合あり（統計モデルでは発生させていない）
    notenDeclaration: true, // 流局時、聴牌でもノーテン宣言可（手牌の開示で聴牌宣言）
    pao: ['大三元', '大四喜', '四槓子'], // 責任払い（統計モデルでは役の種類を持たないため未適用）
    chomboPenaltyPt: 20,
    seating: 'fixed-per-match', // 座位はシーズンを通して試合ごとに定められる。ファイナル最終戦はチームポイントの少ない順に東南西北
    status: {
      // 2026-10-14 に https://m-league.jp/about/ の「Mリーグの公式戦ルール」本文で照合
      basic: 'confirmed-official',
      allLastAgariYame: 'confirmed-official', // アガリやめの規定なし（連荘は親のアガリ・聴牌宣言）
      kiriageMangan: 'confirmed-official', // 30符6翻（場ゾロ込み）は切り上げ満貫
      nagashiMangan: 'confirmed-official', // 役一覧に無い
      leftoverKyotakuToTop: 'confirmed-official',
      leftoverKyotakuTieAtTop: 'confirmed-official', // 均等割り（1000点を3名なら400・300・300）
      riichiNeedsThousand: 'confirmed-official', // 制限なし（門前ならリーチ可、持ち点がなくても続行）
      tieRemainderToDealerSide: 'confirmed-official',
      kazoeYakuman: 'confirmed-official',
      notenDeclaration: 'confirmed-official',
      seating: 'confirmed-official',
    },
  },
  riichiNeedsThousand: false,
  regular: {
    teams: 10, totalGames: 300, gamesPerTeam: 120,
    start: '2026-09-14', end: '2027-03-02',
    twoTableFrom: '2026-09-21', twoTableTo: '2026-12-25',
    openingCard: ['earth-jets', 'konami', 'abemas', 'pirates'],
    weekdays: [1, 2, 4, 5], // 公式「日程・結果」9月〜3月の開催日と照合
    breaks: [['2026-12-26', '2027-01-03']],
    advance: 6,
    personalMin: 20, personalMax: 40,
    status: { structure: 'confirmed', weekdays: 'confirmed-official', breaks: 'confirmed-official', fixtures: 'confirmed-official', personalLimits: 'confirmed' },
  },
  semi: { teams: 6, totalGames: 30, gamesPerTeam: 20, advance: 4, carryRate: 0.5, startEstimate: '2027-03-15', status: { structure: 'confirmed', dates: 'unverified' } },
  final: { teams: 4, totalGames: 16, gamesPerTeam: 16, carryRate: 0.5, startEstimate: '2027-04-26', status: { structure: 'confirmed', dates: 'unverified' } },
  carryRounding: 'plus-0.05', // 50%持越しで小数第2位が出た場合 +0.05 して小数第1位に（例 +50.05→+50.1, ▲50.05→▲50.0）
  standingsTie: { status: 'unverified', note: 'ステージ終了時の同点順位決定は未確認。暫定：前ステージ順位→トップ数→抽選' },
  awards: {
    minGames: 20, // 個人各賞の受賞に必要な出場試合数（レギュラー）
    scope: 'regular',
    list: [
      { key: 'mvp', name: '個人スコア賞（MVP）', tie: '出場試合数が少ない→トップ数が多い→同着は複数受賞' },
      { key: 'highScore', name: '最高スコア賞', tie: '同着は複数受賞（素点で判定）' },
      { key: 'avoidLast', name: '4着回避率賞', tie: '出場試合数が多い→同着は複数受賞' },
      { key: 'mostTops', name: '最多トップ賞', tie: '出場試合数が少ない→同着は複数受賞' },
    ],
    status: 'confirmed-secondary',
  },
  roster: {
    size: 4, minSize: 3, mixedGender: true,
    mixedGenderSource: { url: 'https://m-league.jp/10月に開幕する2019シーズンの概要について/', checkedAt: '2026-10-14', note: '2019年の義務化を公式発表で確認。2026-27への継続適用。' },
    replacementRule: { consecutiveMissedSemis: 2, sameLineup: true, minChanges: 1 },
    noImmediateResignAfterRelease: true,
    draftOrder: 'reverse-final-standing',
    draftLottery: false,
    eligibleOrgs: ['jpml', 'npm', 'saikouisen', 'rmu', 'mu'],
    status: { mixedGender: 'confirmed-official', replacementRule: 'confirmed', draft: 'confirmed' },
  },
  offseason: {
    awardsDate: '05-20', contractDeadline: '06-10', draftDate: '06-25', prepDate: '07-15', preseasonDate: '09-01',
    status: 'unverified',
    note: '2026年の実績（6/10までに契約公表、6/25ドラフト）を参考にした推定。将来年度はゲーム内の架空日程。',
  },
};

export const RULESETS = { '2026-27': RULES_2026_27 };
export function rulesFor(seasonLabel) {
  // 将来年度は最新の確認済み規定を引き継ぐ（ゲーム内の架空年度）
  return RULESETS[seasonLabel] || RULES_2026_27;
}
