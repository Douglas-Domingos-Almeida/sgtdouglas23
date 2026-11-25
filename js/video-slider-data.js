const editorialVideoDataScriptUrl = document.currentScript.src;

window.UcaEditorialVideoData = Object.freeze([
  {
    id: 'velocista-blumenau',
    title: 'Velocista de Blumenau é dono da melhor marca do mundo na categoria master',
    category: 'Conquistas',
    description: 'Histórias de velocidade e conquistas que inspiram o atletismo Master.',
    duration: 248,
    tone: 'field',
    filename: 'Velocista de Blumenau é dono da melhor marca do mundo na categoria master.mp4',
    posterFilename: 'velocista-blumenau.jpg'
  },
  {
    id: 'bill-collins',
    title: 'Bill Collins M65 world record in 100',
    category: 'Recordes',
    description: 'Um recorde mundial nos 100 metros na categoria M65.',
    duration: 94,
    tone: 'record',
    filename: 'Bill Collins M65 world record in 100.mp4',
    posterFilename: 'bill-collins.jpg'
  },
  {
    id: 'reportagem-blumenau',
    title: 'Atletismo Master velocista mais rápido das Américas é de Blumenau',
    category: 'Reportagem',
    description: 'Uma reportagem sobre o velocista Master de Blumenau.',
    credit: 'Publicado por Douglas Domingos de Almeida em 12 Novembro de 2026.',
    duration: 244,
    tone: 'report',
    filename: 'Atletismo Master velocista mais rápido das Américas é de Blumenau.mp4',
    posterFilename: 'reportagem-blumenau.jpg'
  },
  {
    id: 'doug-thomson',
    title: 'Arizona Masters Track 400M Sprinter Doug Thomson',
    category: 'Pista e treino',
    description: 'Um registro de Doug Thomson na pista, associado aos 400 metros Master.',
    duration: 74,
    tone: 'training',
    filename: 'Arizona Masters Track 400M Sprinter Doug Thomson.mp4',
    posterFilename: 'doug-thomson.jpg'
  },
  {
    id: 'master-pta-2022',
    title: '100m masculino cat 35 anos Master Pta 2022',
    category: 'Competição',
    description: 'Disputa dos 100 metros masculinos na categoria de 35 anos, em 2022.',
    duration: 37,
    tone: 'race',
    filename: '100m masculino cat 35 anos Master Pta 2022.mp4',
    posterFilename: 'master-pta-2022.jpg'
  }
].map((video) => Object.freeze({
  ...video,
  src: new URL(`../Videos/${video.filename}`, editorialVideoDataScriptUrl).href,
  poster: new URL(`../examples/assets/editorial-video/${video.posterFilename}`, editorialVideoDataScriptUrl).href,
  type: 'video/mp4',
  kind: 'local'
})));
