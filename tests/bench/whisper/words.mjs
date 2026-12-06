const SY = ["ka","lo","mi","ren","tu","sa","vo","pel","da","ni","ro","fe","gu","ta","bi","sho","wen","ma","li","zo"];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
export const uniq = () => Array.from({ length: 6 }, () => SY[Math.floor(rnd() * 20)] + SY[Math.floor(rnd() * 20)] + Math.floor(rnd() * 1000)).join(" ");
