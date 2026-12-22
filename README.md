# Rewind the Ship

Protótipo 2,5D em Three.js: nave libélula articulada, deserto Noite de Vidro, sonar, corações e rewind com estética VHS.

## Jogar

WASD ou setas: pilotar. Espaço: sonar. Shift: impulso. Após um impacto, R ou giro anti-horário do knob: rebobinar usando uma carga de coração. P/Esc: pausa. M: som. Em telas de toque, use o direcional e o knob; toque na cena para sonar ou segure para acelerar.

Cada coração concede uma carga; o rewind recupera a vida e volta cerca de três segundos. Corações já coletados não reaparecem. Sem carga ou após o prazo de recuperação, a partida termina. Alcance o portal no fim do percurso.

## Qualidade

Leve: até 960 px, sombras 512, sem bloom. Equilibrado: até 1440 px, sombras 1024, bloom. Cinemático: até 1920 px, sombras 2048 e bloom mais forte. As três opções preservam o gameplay. A opção de efeitos reduzidos desativa bloom e suaviza o VHS. Requer navegador com WebGL 2.

## Desenvolvimento

Node.js 20.19+ ou 22.12+. Execute `npm ci`, `npm run dev`. Validação: `npm test`, `npm run check`, `npm run build`. A pasta `dist` é estática, sem servidor ou chaves de API. Todos os assets usados estão em `public`; não há dependência de pastas externas.

## Publicação

O workflow GitHub Pages testa e compila a cada push em main. Configurar Pages para GitHub Actions. Os caminhos relativos permitem servir sob o prefixo do repositório.

## Escopo desta versão

Uma fase jogável, Noite de Vidro. As artes conceituais adicionais são referências para evolução dos ambientes, não fases já implementadas. A versão nativa ESP32-S3 do projeto ES5 permanece separada.
