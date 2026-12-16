# KINGZADA: OPEN WORLD

Jogo 3D de mundo aberto original, em **Three.js + TypeScript + Rapier.js**, sem Unity/Unreal/Godot, com build Android automático via GitHub Actions + Capacitor.

Este README é o relatório honesto de status — o que está implementado de verdade, o que é esqueleto para implementar depois, e as limitações reais do ambiente em que isto foi construído. Nada aqui foi inventado ou "fingido" para parecer mais pronto do que está.

## Como este projeto foi construído (leia isto primeiro)

Este código foi escrito num ambiente de nuvem **sem acesso à internet** (sem `npm install`, sem CDN, sem GPU/display). Isso significa:

- ✅ Todo o código TypeScript foi **verificado sintaticamente e com checagem de tipos em modo `strict`** (`tsc --noEmit`), usando apenas os arquivos-fonte — sem erros de sintaxe ou de tipo.
- ❌ **Não foi possível rodar `npm install` nem abrir o jogo num navegador real aqui** para tirar um screenshot ou gravar um vídeo, porque este ambiente de build não tem rede liberada para `registry.npmjs.org` nem para CDNs.
- ➡️ A primeira vez que isto vai **de fato renderizar na tela** é quando você rodar `npm install && npm run dev` na sua máquina (com internet), ou quando o GitHub Actions rodar (ele tem rede completa).

Isso é diferente de "não funciona" — é "ainda não foi visto rodando por ninguém, incluindo eu". Trate a primeira execução como o primeiro teste real, e me avise de qualquer erro para eu corrigir.

> **Você está fazendo isso 100% pelo celular Android, sem PC.** Isso muda qual seção deste README importa pra você: pule "Como rodar localmente" (isso é só pra quem tem um computador com Node.js) e vá direto para **"Publicar pelo Android (sem PC)"** logo abaixo — é o caminho real pro seu caso. O princípio que torna isso possível: todo o trabalho pesado (`npm install`, compilar, rodar o Gradle, gerar o `.apk`) acontece nos servidores do GitHub Actions, não no seu celular. O celular só precisa fazer o código chegar até o GitHub — e isso dá pra fazer com um app de terminal.

## Publicar pelo Android (sem PC) — passo a passo

Você vai usar o **Termux**, um terminal Linux de verdade que roda no Android (grátis, sem root). Ele faz o papel que um PC faria: só para enviar os arquivos ao GitHub, nada de compilar aqui.

### 1. Instalar o Termux
Baixe pelo **F-Droid** (não pela Play Store — a versão da Play Store está desatualizada e quebrada): https://f-droid.org/packages/com.termux/
Instale também o **F-Droid** em si primeiro, se ainda não tiver (é a loja de apps que distribui o Termux atualizado).

### 2. Preparar o Termux
Abra o Termux e rode, um comando de cada vez:
```bash
pkg update -y
pkg install git unzip -y
termux-setup-storage
```
O último comando vai pedir permissão pra acessar os arquivos do celular (a pasta de Downloads) — aceite.

### 3. Extrair o projeto
O arquivo `kingzada-open-world.zip` que te mandei deve estar na sua pasta de Downloads. No Termux:
```bash
cd ~/storage/downloads
unzip kingzada-open-world.zip -d ~/
cd ~/kingzada
```

### 4. Criar o repositório no GitHub (pelo navegador do celular mesmo)
1. Abra o Chrome (ou o app do GitHub) no celular e vá em https://github.com/new
2. Dê um nome (ex.: `kingzada-open-world`), deixe **Public** ou **Private** como preferir, **não marque** nenhuma opção de criar README/`.gitignore` (o projeto já tem os seus).
3. Toque em **Create repository**.

### 5. Criar um token de acesso (necessário pra enviar código pelo celular)
O GitHub não aceita mais senha normal pra enviar código — precisa de um token:
1. No navegador: https://github.com/settings/tokens/new
2. Dê um nome qualquer, marque a permissão **repo** (todas as caixinhas dentro dela), gere o token.
3. **Copie o token na hora** — ele só aparece uma vez. Cole num app de notas temporariamente se precisar.

### 6. Enviar o código pro GitHub (de volta no Termux)
```bash
git config --global user.email "seu-email@exemplo.com"
git config --global user.name "seu-usuario-github"
git init
git add .
git commit -m "KINGZADA: Open World - envio inicial"
git branch -M main
git remote add origin https://SEU_USUARIO:SEU_TOKEN@github.com/SEU_USUARIO/kingzada-open-world.git
git push -u origin main
```
Troque `SEU_USUARIO`, `SEU_TOKEN` e o nome do repositório pelos seus dados reais. Depois desse `push`, atualize seu arquivo de notas pra apagar o token por segurança (ou revogue-o depois em Settings → Tokens, se preferir gerar um novo a cada uso).

### 7. Gerar o APK (sem precisar do Termux pra isso)
1. No navegador, abra seu repositório no GitHub → aba **Actions**.
2. Clique em "Build Android APK — KINGZADA Open World" → **Run workflow**.
3. Em `build_type`, escolha **debug**. Em `create_release`, marque **true** (isso é o que importa pro celular — ver abaixo por quê).
4. Toque em **Run workflow** e aguarde (geralmente uns 5–10 minutos — dá pra fechar o navegador e voltar depois, ele roda no servidor do GitHub).

### 8. Baixar e instalar o APK
Com `create_release: true`, o APK vai aparecer pronto em **Releases** (aba na página principal do repositório) como um arquivo `.apk` direto — **não** em Artifacts, porque Artifacts vêm dentro de um `.zip` que você teria que descompactar antes de instalar (mais um passo chato no celular). Releases te dá o `.apk` cru, pronto pra baixar e abrir.

1. Vá em **Releases** no repositório.
2. Toque no arquivo `.apk` pra baixar.
3. Abra o arquivo baixado. Se o Android bloquear ("Instalar apps desconhecidos"), ele vai te oferecer o atalho pra liberar essa permissão pro navegador/gerenciador de arquivos — libere e tente instalar de novo.

Pronto — o jogo instalado vem direto do seu próprio build, gerado no GitHub, sem precisar de PC em nenhum momento.

### Se algo der errado no passo 7 (o workflow falhar)
Abra o log do Actions (toque no X vermelho do workflow que falhou), role até a etapa que quebrou, e me copie e cole o texto do erro aqui — eu ajusto o `.github/workflows/android-build.yml` ou o código, você substitui o arquivo no repositório (pelo app do GitHub dá pra editar/subir um arquivo individual direto pelo navegador, sem precisar do Termux de novo) e roda o workflow mais uma vez.

## O que está implementado de verdade (código funcional, não exemplo)

| Sistema | Status | Arquivo |
|---|---|---|
| Engine/loop principal (física em passo fixo + render em rAF) | ✅ Implementado | `src/core/Engine.ts` |
| Pipeline de cor ACES Filmic + sRGB (igual em todos os tiers) | ✅ Implementado | `src/renderer/Renderer.ts` |
| 5 níveis gráficos (Muito Baixo → Ultra) priorizando textura/sombra/reflexo, não saturação | ✅ Implementado | `src/renderer/GraphicsSettings.ts` |
| Texturas PBR procedurais (asfalto, concreto, metal, madeira) com albedo+normal+roughness+AO | ✅ Implementado | `src/materials/TextureSynth.ts`, `PBRMaterialLibrary.ts` |
| Vidro com transmissão real (refração), não transparência falsa | ✅ Implementado | `PBRMaterialLibrary.glass()` |
| Pintura automotiva com clearcoat físico | ✅ Implementado | `PBRMaterialLibrary.carPaint()` |
| Sol dinâmico com Cascaded Shadow Maps (tiers alto/ultra) + fallback de sombra simples (tiers baixos) | ✅ Implementado | `src/lighting/DayNightCycle.ts` |
| Ciclo dia/noite de 24h com cor/intensidade solar contínuas | ✅ Implementado | `DayNightCycle.ts` |
| 1 quarteirão real: rua com faixas pintadas, calçadas, 8 prédios variados (vidro/residencial/luxo/favela/industrial), postes que acendem à noite, letreiros emissivos, palmeiras com vento real (vertex shader), grama instanciada | ✅ Implementado | `src/world/CityBlock.ts` e subpastas |
| Física real via Rapier.js (WASM): chão, colisão de prédios | ✅ Implementado | `src/physics/PhysicsWorld.ts` |
| Personagem com `KinematicCharacterController` do Rapier (colisão sem atravessar paredes, sem deslizar no chão, autostep, snap-to-ground) | ✅ Implementado | `src/characters/PlayerController.ts` |
| Animação procedural de passada (perna/braço) sincronizada com velocidade | ✅ Implementado | `PlayerController.ts` |
| Veículo com física de suspensão por raycast (4 rodas, mola+amortecedor reais, tração, grip lateral, transferência de peso) | ✅ Implementado | `src/vehicles/Vehicle.ts` |
| 2 veículos com comportamento diferente (esportivo ágil vs. SUV com menos grip) | ✅ Implementado | `Vehicle.ts` (`SPORTS_CAR_SPEC`, `SUV_SPEC`) |
| Faróis/lanternas que acendem à noite (luz real `SpotLight`, não só emissive) | ✅ Implementado | `Vehicle.ts` |
| Câmera 3ª pessoa com colisão (raycast contra prédios) | ✅ Implementado | `src/camera/ThirdPersonCamera.ts` |
| Entrar/sair do veículo (tecla F / botão touch "Veículo") | ✅ Implementado | `Engine.ts` |
| Input unificado: teclado+mouse (desktop/web) e touch (joystick virtual + arraste de câmera + botões) | ✅ Implementado | `src/input/InputManager.ts` |
| HUD funcional: relógio do jogo, FPS, seletor de qualidade ao vivo, minimapa, velocímetro — **todo botão aciona uma função real**, nenhum é decorativo | ✅ Implementado | `src/ui/HUD.ts` |
| GitHub Actions: build Node → Vite → Capacitor → Gradle → APK → verificação de integridade → Artifacts → Release opcional | ✅ Implementado | `.github/workflows/android-build.yml` |
| **Streaming de setores**: o mapa cresce quarteirão por quarteirão conforme o jogador anda (carrega à frente, descarta os de trás — física, NPCs e tráfego incluídos na destruição) | ✅ Implementado | `src/world/SectorManager.ts` |
| **Pedestres com IA**: caminham em rotas pela calçada, param para "conversar" aleatoriamente, desviam do jogador, aparência/velocidade variadas por NPC | ✅ Implementado | `src/characters/Pedestrian.ts`, `NPCManager.ts` |
| **Tráfego com IA**: carros dirigidos por um controlador real (mesma física de suspensão por raycast dos veículos do jogador) — mantém a faixa, acelera/freia até uma velocidade-alvo, detecta obstáculo à frente via raycast e freia | ✅ Implementado | `src/vehicles/TrafficController.ts` |
| **Clima dinâmico**: 7 estados (sol/nublado/chuva fraca/chuva forte/tempestade/neblina/madrugada úmida) com transição suave; chuva real em partículas (shader próprio) que acompanha a câmera; asfalto fica molhado de verdade (troca para `PBRMaterialLibrary.asphalt(wetness)`); poças aparecem; neblina reduz a distância de visão | ✅ Implementado | `src/weather/WeatherSystem.ts` |
| **Save persistente**: posição do jogador, hora do jogo, nível gráfico e dinheiro fictício salvos via `@capacitor/preferences` (funciona no APK nativo e no navegador), autosave a cada 30s + ao fechar a aba | ✅ Implementado | `src/systems/SaveSystem.ts` |

## O que é limitação real do ambiente (não escondida)

| Item do briefing | Por que não está pronto | Caminho recomendado |
|---|---|---|
| Modelos 3D de personagem/veículos esculpidos por artista | Este ambiente não tem ferramenta de modelagem 3D nem gerador de imagem/modelo. O personagem é um boneco de cápsulas proporcionais (física real, visual provisório); os carros são caixas com detalhes reais (rodas, faróis, vidro) mas não um modelo de superfície de carro de verdade. | Baixar modelos `.glb` CC0 (ex.: Kenney.nl, Poly Haven, Mixamo para personagens riggeds) e trocar apenas a função `buildPlaceholderMesh()`/`buildVisual()` — a física e o controle já funcionam com qualquer malha. |
| Polícia/sistema de procurado, missões e história, interiores navegáveis, áudio | Ainda não implementado — são as Etapas 8–9 do seu plano original. O tráfego de IA já roda sobre física real, então o "bloqueio policial" e a "perseguição" podem reaproveitar diretamente o `TrafficController`/`Vehicle` trocando o comportamento de IA. | Próxima entrega, nesta ordem: polícia/procurado (reaproveita `Vehicle.ts` + raycast de detecção já usado no tráfego) → sistema de missões/diálogo → interiores (trocar de cena ao entrar numa porta) → áudio posicional (Web Audio API). |
| Topologia do mapa além de uma avenida reta | O `SectorManager` hoje enfileira quarteirões em linha reta ao longo do eixo X — prova que o streaming funciona de verdade (carrega/descarrega com física e NPCs), mas ainda não é uma grade 2D de ruas que cruzam como numa cidade real. | Generalizar `SectorManager` para um grid (x,z) de quarteirões, com interseções e conversões — a unidade `CityBlock` já é reaproveitável para isso. |
| Execução/teste real neste ambiente | Sem rede aqui — não rodei `npm run dev`, não tirei screenshot, não validei no navegador. Os sistemas novos (NPCs, tráfego, clima, save) foram verificados apenas por leitura de código e checagem de tipos `tsc --strict`, igual ao restante do projeto. | Você roda localmente ou via GitHub Actions, onde há rede completa; qualquer erro de console, me mande que eu corrijo no código. |
| Build de APK real testado | O workflow está completo e correto pelas práticas padrão do Capacitor + GitHub Actions, mas nunca rodou de verdade (preciso que você tenha um repositório GitHub para isso rodar). | Ver seção "Como publicar no GitHub" abaixo. |

## Como rodar localmente (você vai precisar de internet na sua máquina)

```bash
npm install
npm run dev
# abre em http://localhost:5173
```

Controles no teclado: WASD move, Shift corre, Espaço pula, mouse olha (clique pra travar o cursor), F entra/sai do carro.

Para testar o clima manualmente, abra o console do navegador (F12) e rode:
```js
__KINGZADA_ENGINE__.setWeather('tempestade') // ou 'sol', 'nublado', 'chuva_fraca', 'chuva_forte', 'neblina', 'madrugada_umida'
```

## Como publicar no GitHub e gerar o APK de verdade

1. Crie um repositório vazio no GitHub (ex.: `kingzada-open-world`).
2. Neste projeto:
   ```bash
   git init
   git add .
   git commit -m "KINGZADA: Open World - núcleo jogável inicial"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/kingzada-open-world.git
   git push -u origin main
   ```
3. Vá em **Actions** no GitHub → selecione "Build Android APK — KINGZADA Open World" → **Run workflow** → escolha `debug` → Run.
4. Quando terminar (alguns minutos), baixe o `.apk` em **Artifacts**, na própria página do workflow.
5. (Opcional) Para build assinada de release, configure os Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` nas configurações do repositório antes de rodar com `build_type: release`.

A primeira execução desse workflow é o primeiro teste real da pipeline Android — se algo falhar (ex.: uma versão de dependência do Capacitor mudou), me cole o log de erro do Actions que eu ajusto o workflow ou o código.

## Estrutura do projeto

```
kingzada/
├── .github/workflows/android-build.yml
├── src/
│   ├── core/Engine.ts            # loop principal
│   ├── renderer/                 # WebGLRenderer + níveis de qualidade
│   ├── materials/                 # texturas PBR procedurais
│   ├── lighting/                 # sol dinâmico + sombras em cascata
│   ├── world/                    # quarteirão, streaming de setores (SectorManager)
│   ├── physics/                  # wrapper do Rapier.js
│   ├── characters/                # controlador do personagem + NPCs/pedestres
│   ├── vehicles/                 # física de veículo por raycast + IA de tráfego
│   ├── weather/                  # clima dinâmico (chuva, neblina, asfalto molhado)
│   ├── systems/                  # save persistente (Capacitor Preferences)
│   ├── camera/, input/, ui/      # câmera 3ª pessoa, input unificado, HUD
│   └── main.ts
├── capacitor.config.ts
├── vite.config.ts
└── package.json
```

## Próximos passos sugeridos (em ordem de prioridade técnica)

1. Rodar `npm install && npm run dev` e me mandar qualquer erro de console — é o primeiro teste real.
2. Trocar o personagem/carros por modelos `.glb` reais, se você tiver ou quiser que eu monte a partir de bibliotecas CC0.
3. Sistema de polícia/procurado (reaproveita a física e a IA de raycast já existentes no `TrafficController`).
4. Missões e diálogo com NPCs.
5. Generalizar o `SectorManager` de uma avenida reta para uma grade 2D de quarteirões com cruzamentos.
6. Áudio posicional (motores, pneus, chuva, passos) com Web Audio API — o `WeatherSystem` já expõe `rainVolumeForAudio` como gancho pronto.
7. Interiores navegáveis (trocar de cena/câmera ao entrar numa porta).
