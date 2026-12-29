// Six finished mosaics, each set by hand as 8 rows of 12 tiles. They are pictures, not level data.
// A tile is written as shape, colour, ground colour and, for shapes that turn, a quarter turn.
// "Tcn2" is a half tile (T) in cyan (c) on midnight (n), turned twice. art.js lists the letters.

export const COLUMNS = 12;
export const ROWS = 8;

/**
 * `focus` is the row and column shown in the close-up when a mosaic goes on the board.
 * `key` lists tiles from the featured mosaic to name in its gallery caption.
 */
export const MOSAICS = [
  {
    id: 'prism-grotto',
    focus: [8, 6],
    key: ['Gai', 'Ccn', 'Dvn', 'Pcn', 'Xan', 'Qai2'].map(tile),
    tiles: `
      Nii  Tvn1 Tvn0 Tin1 Tin0 Tvn1 Tvn0 Tin1 Tin0 Tvn1 Tvn0 Nii
      Nvn  Nnn  Xfn  Nnn  Nnn  Tcn2 Tcn3 Nnn  Nnn  Xfn  Nnn  Nvn
      Rin  Nnn  Nnn  Dvn  Tcn2 Qai2 Qai3 Tcn3 Dvn  Nnn  Nnn  Rin
      Nvn  Gvn  Nnn  Drn  Tcn1 Qai1 Qai0 Tcn0 Drn  Nnn  Gvn  Nvn
      Nin  Nnn  Pcn  Nnn  Nnn  Tcn1 Tcn0 Nnn  Nnn  Pcn  Nnn  Nin
      Rin  Tvn2 Tvn3 Ccn  Nnn  Xan  Xan  Nnn  Ccn  Tvn2 Tvn3 Rin
      Tin2 Gvi  Gvi  Tin3 Ccn  Cvn  Cvn  Ccn  Tin2 Gvi  Gvi  Tin3
      Nii  Gci  Rii  Dci  Nii  Gai  Gai  Nii  Dci  Rii  Gci  Nii`,
  },
  {
    id: 'sunken-sun',
    focus: [3, 6],
    tiles: `
      Nnn  Nnn  Xfn  Nnn  Nvn  Nvn  Nvn  Nvn  Nnn  Nnn  Xfn  Nnn
      Nnn  Mfn  Nvn  Nrv  Qar2 Nar  Nar  Qar3 Nrv  Nvn  Nvn  Nnn
      Nvn  Nvn  Nrv  Dar  Nar  Qaa2 Qaa3 Nar  Dar  Nrv  Nvn  Nvn
      Nvn  Nrv  Dar  Dar  Nar  Qaa1 Qaa0 Nar  Dar  Dar  Nrv  Nvn
      Wcn  Wcn  Wcn  Wac  Wac  Wac  Wac  Wac  Wac  Wcn  Wcn  Wcn
      Wcn  Wjn  Wcn  Wcn  Wac  Wac  Wac  Wac  Wcn  Wcn  Wjn  Wcn
      Win  Win  Wcn  Win  Win  Wan  Wan  Win  Win  Wcn  Win  Win
      Win  Frn  Win  Win  Win  Win  Win  Win  Xan  Win  Fjn  Win`,
  },
  {
    id: 'starlit-foundry',
    focus: [2, 2],
    tiles: `
      Rin  Nnn  Kin  Nnn  Nnn  Xfn  Xfn  Nnn  Nnn  Kin  Nnn  Rin
      Nnn  Kan  Nnn  Xcn  Nnn  Tan3 Tan2 Nnn  Xcn  Nnn  Kan  Nnn
      Kin  Nnn  Rin  Nnn  Tan1 Qra2 Qra3 Tan0 Nnn  Rin  Nnn  Kin
      Nnn  Kcn  Nnn  Rin  Tan2 Qra1 Qra0 Tan3 Rin  Nnn  Kcn  Nnn
      Rin  Nnn  Kan  Nnn  Nnn  Tan0 Tan1 Nnn  Nnn  Kan  Nnn  Rin
      Nnn  Rin  Nnn  Xfn  Rin  Nnn  Nnn  Rin  Xfn  Nnn  Rin  Nnn
      Dan  Drn  Dan  Drn  Dan  Drn  Drn  Dan  Drn  Dan  Drn  Dan
      Rin  Kan  Rin  Kan  Rin  Kan  Kan  Rin  Kan  Rin  Kan  Rin`,
  },
  {
    id: 'velvet-lagoon',
    focus: [3, 2],
    tiles: `
      Nnn  Xfn  Nnn  Nnn  Nnn  Nnn  Nnn  Xfn  Nnn  Qfv2 Qfv3 Nnn
      Nnn  Nnn  Nnn  Xcn  Nnn  Nnn  Nnn  Nnn  Nnn  Qfv1 Qfv0 Xfn
      Nin  Lrv0 Lrv1 Nin  Nin  Xfi  Nin  Nin  Nin  Nin  Nin  Nin
      Nvn  Lrv1 Lrv0 Nvn  Lvi0 Lvi1 Nvn  Lrv0 Lrv1 Nvn  Cjv  Nvn
      Wjn  Wcn  Wjn  Wcn  Lvi1 Lvi0 Wjn  Lrv1 Lrv0 Wfc  Wfc  Wcn
      Wcn  Wjn  Wcn  Wjn  Wcn  Wjn  Wcn  Wjn  Wcn  Wfc  Wfc  Wjn
      Win  Frj  Win  Wjn  Win  Wcn  Win  Ljn0 Ljn1 Win  Wfc  Win
      Win  Win  Win  Win  Fvj  Win  Win  Ljn1 Ljn0 Win  Win  Win`,
  },
  {
    id: 'copper-bloom',
    focus: [3, 5],
    tiles: `
      Kan  Nvn  Fvn  Nnn  Ljn0 Trn2 Trn3 Ljn1 Nnn  Fvn  Nvn  Kan
      Djn  Nnn  Nnn  Lan0 Nnn  Drn  Drn  Nnn  Lan1 Nnn  Nnn  Djn
      Kan  Nvn  Ljn0 Nnn  Lan0 Tan2 Tan3 Lan1 Nnn  Ljn1 Nvn  Kan
      Djn  Nnn  Trn2 Drn  Tan2 Qfa2 Qfa3 Tan3 Drn  Trn3 Nnn  Djn
      Djn  Nnn  Trn1 Drn  Tan1 Qfa1 Qfa0 Tan0 Drn  Trn0 Nnn  Djn
      Kan  Nvn  Ljn1 Nnn  Lan1 Tan1 Tan0 Lan0 Nnn  Ljn0 Nvn  Kan
      Djn  Nnn  Nnn  Lan1 Nnn  Drn  Drn  Nnn  Lan0 Nnn  Nnn  Djn
      Kan  Nvn  Fvn  Nnn  Ljn1 Trn1 Trn0 Ljn0 Nnn  Fvn  Nvn  Kan`,
  },
  {
    id: 'moonglass-atrium',
    focus: [5, 3],
    tiles: `
      Rin  Rin  Rin  Rin  Rin  Tci2 Tci3 Rin  Rin  Rin  Rin  Rin
      Nin  Qci2 Qci3 Nin  Tci2 Xfn  Xfn  Tci3 Nin  Qci2 Qci3 Nin
      Rin  Nnn  Xfn  Rin  Ncn  Qfn2 Qfn3 Ncn  Rin  Xfn  Nnn  Rin
      Nin  Mfn  Nnn  Nin  Ncn  Qfn1 Qfn0 Ncn  Nin  Nnn  Mfn  Nin
      Rin  Gcn  Gfn  Rin  Ncn  Nnn  Nnn  Ncn  Rin  Gfn  Gcn  Rin
      Nin  Ncn  Ncn  Nin  Gcn  Gfn  Gfn  Gcn  Nin  Ncn  Ncn  Nin
      Dfn  Din  Dfn  Din  Dfn  Dcn  Dcn  Dfn  Din  Dfn  Din  Dfn
      Din  Dfn  Din  Dfn  Dcn  Dfn  Dfn  Dcn  Dfn  Din  Dfn  Din`,
  },
].map((mosaic) => ({ ...mosaic, tiles: mosaic.tiles.trim().split(/\s+/).map(tile) }));

export function tile(code) {
  const [motif, hue, ground, turn = '0'] = code;
  return { motif, hue, ground, turn: Number(turn) };
}
