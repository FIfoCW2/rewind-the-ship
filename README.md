# Rewind the Ship

Protótipo 2,5D em Three.js: nave libélula articulada, três mundos desérticos, sonar, corações e rewind com estética VHS.

## Jogar

WASD ou setas: pilotar. Espaço: sonar. Shift: impulso. E ou botão ⟳: giro de 360° (visual, sem invulnerabilidade). Após um impacto, R ou giro anti-horário do knob: rebobinar usando uma carga de coração. P/Esc: pausa. M: som. Em telas de toque, use o direcional e o knob; toque na cena para sonar ou segure para acelerar.

Cada coração concede uma carga; o rewind recupera a vida e volta cerca de três segundos. Corações já coletados não reaparecem. Sem carga ou após o prazo de recuperação, a partida termina. Alcance o portal no fim do percurso.

## Qualidade

Leve: até 960 px, sombras 512, sem bloom. Equilibrado: até 1440 px, sombras 1024, bloom. Cinemático: até 1920 px, sombras 2048 e bloom mais forte. As três opções preservam o gameplay. A opção de efeitos reduzidos desativa bloom e suaviza o VHS. Requer navegador com WebGL 2.

## Desenvolvimento

Node.js 20.19+ ou 22.12+. Execute `npm ci`, `npm run dev`. Validação: `npm test`, `npm run check`, `npm run build`. A pasta `dist` é estática, sem servidor ou chaves de API. Todos os assets usados estão em `public`; não há dependência de pastas externas.

## Publicação

O workflow GitHub Pages testa e compila a cada push em main. Configurar Pages para GitHub Actions. Os caminhos relativos permitem servir sob o prefixo do repositório.

## Escopo desta versão

Três fases selecionáveis: Mar de Dunas, Cânions de Cobre e Templos do Tempo. Ao vencer, Próxima fase continua a expedição. Cada fase começa com uma nova vida e zero cargas. Cenários 3D procedurais com ruínas, fissuras de energia e ampulheta monumental, geometria agrupada, partículas limitadas e apenas o mundo selecionado na memória. As posições de corações, emissores e o padrão aleatório variam por fase. O percurso base mantém os mesmos obstáculos estáticos. A versão nativa ESP32-S3 do projeto ES5 permanece separada.

Diagnóstico opcional: `?stats=1` exibe FPS, chamadas de desenho e triângulos. Parâmetros `level=dunes`, `level=canyons`, `level=temples` e `quality=low|balanced|cinematic`. Os testes verificam a travessia dos três percursos e a preservação dos materiais e articulações após otimização.

A Libélula inclina e gira suavemente nas manobras. O giro de 360° dura 0,85 s, tem intervalo de 1,3 s e fica registrado nos snapshots: o rewind reproduz a rotação ao contrário. Efeitos reduzidos desativa o giro completo e diminui a inclinação.

Ao sofrer impacto, o knob aparece no centro da tela. Ao girá-lo (ou usar R), a câmera aproxima da ampulheta real da nave, escurece o entorno, acompanha sua inversão luminosa e inicia o VHS/rewind. O enquadramento retorna suavemente ao voo. A sequência dura 1,8 s antes da reprodução do histórico; efeitos reduzidos usa aproximação menor.
