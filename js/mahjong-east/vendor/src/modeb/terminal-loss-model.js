// Generated from self-play; conditional houtei ron loss, honba excluded.
export const TERMINAL_LOSS_MODEL={
  "schema": "terminal-ron-loss-model/1",
  "origin": "generated-not-professional-records",
  "seed": 163000,
  "seeds": 256,
  "trainingSha256": "c4a2bc026c5a7e76c477e34153ba2e8dc04ba5912f64e664d164d1dd495fa28c",
  "fitterSha256": "95d42fd9f9a9ae76407e99eb2d532ba3a0ea7c0f5338a3b44692fd142c2b3f26",
  "minimumCandidates": 30,
  "minimumSeeds": 20,
  "groups": {
    "0:1": {
      "n": 18,
      "seeds": 17,
      "mean": 9311.111111111111,
      "ci95": [
        7994.961929599085,
        10627.260292623138
      ],
      "supported": false
    },
    "1:0": {
      "n": 111,
      "seeds": 78,
      "mean": 10175.675675675675,
      "ci95": [
        9212.293355353497,
        11139.057995997853
      ],
      "supported": true
    },
    "0:0": {
      "n": 155,
      "seeds": 109,
      "mean": 7029.032258064516,
      "ci95": [
        6517.941307796431,
        7540.123208332601
      ],
      "supported": true
    },
    "1:1": {
      "n": 10,
      "seeds": 10,
      "mean": 17330,
      "ci95": [
        14261.37293402676,
        20398.62706597324
      ],
      "supported": false
    }
  }
};
for(const g of Object.values(TERMINAL_LOSS_MODEL.groups)){Object.freeze(g.ci95);Object.freeze(g);}Object.freeze(TERMINAL_LOSS_MODEL.groups);Object.freeze(TERMINAL_LOSS_MODEL);
