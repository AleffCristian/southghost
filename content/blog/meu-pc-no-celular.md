---
title: "Meu PC agora mora no meu celular"
date: 2026-12-31T00:10:00-03:00
description: "Como peguei os sensores do HWiNFO e coloquei meu computador em 3D no celular, com a temperatura de cada peça ao vivo."
tags:
  - Programação
  - Hardware
  - C#
  - Pessoal
featured: false
images: ["/imagens/posts/meu-pc-no-celular/capa.jpg"]
imageZoom: true
---

Todo computador já sabe a própria temperatura. O problema é que essa informação fica presa dentro dele, numa janela feia, justamente na tela que está ocupada quando eu mais preciso olhar.

Esses dias eu tava com insônia e resolvi testar uma ideia: e se o meu PC aparecesse no celular? Não uma tabela de números. O meu PC mesmo, em 3D, com as ventoinhas vermelhas e a temperatura em cima de cada peça.

O resultado é este:

![As telas do app: o PC em 3D no modo calor, com as abas de processador e placa de vídeo atrás](/imagens/posts/meu-pc-no-celular/app-telas.jpg)

Vou documentar aqui como funciona, antes que eu esqueça. Tem código, mas se você não programa pode ler do mesmo jeito: depois de cada trecho eu explico o que ele faz.

---

## O que é o HWiNFO

Processador, placa de vídeo, SSD e placa-mãe têm sensores. Eles medem temperatura, voltagem, consumo e rotação o tempo todo.

O [HWiNFO](https://www.hwinfo.com) é um programa de Windows que lê tudo isso e mostra na tela. Eu já usava. Este é o resumo da minha máquina:

![Resumo do sistema no HWiNFO: Ryzen 7 5700X3D, placa-mãe ASUS TUF B550M-PLUS e RTX 5070](/imagens/posts/meu-pc-no-celular/hwinfo-resumo.jpg)

E esta é a janela de sensores, que é a parte que interessa:

![Janela de sensores do HWiNFO, com uma lista longa de leituras do processador e da memória](/imagens/posts/meu-pc-no-celular/hwinfo-sensores.jpg)

Isso é só o começo da lista. Ela continua por muito tempo.

Dava para escrever um programa que conversa direto com cada sensor. Mas cada fabricante faz de um jeito, e **eu estaria refazendo, pior, uma coisa que já existe e funciona**. Preferi deixar o HWiNFO medir e só pegar o resultado.

---

## A arquitetura

O caminho do número, do sensor até o celular, é este:

```text
sensores do PC
      ↓
HWiNFO
      ↓
memória compartilhada
      ↓
serviço em C# no Windows
      ↓
Wi-Fi de casa
      ↓
página web no celular
```

Cada parte tem uma responsabilidade:

- **HWiNFO:** mede.
- **Serviço em C#:** lê, organiza e entrega.
- **Página web:** desenha.

Não tem banco de dados nem nuvem. Também não tem aplicativo de loja: o "app" é uma página que o próprio PC serve, e o celular abre pelo navegador.

---

## Lendo a memória compartilhada

O HWiNFO tem uma opção chamada **Shared Memory Support**. Com ela ligada, ele copia todas as leituras para um pedaço da memória do Windows que outros programas também podem ler.

Pensa num mural no corredor do prédio. O HWiNFO prega os números lá. Quem passar, lê, sem precisar bater na porta de ninguém.

Para abrir esse mural em C#, o essencial é isto:

```csharp {filename="HwInfo.cs"}
using var map = MemoryMappedFile.OpenExisting(
    @"Global\HWiNFO_SENS_SM2", MemoryMappedFileRights.Read);
using var view = map.CreateViewStream(0, 0, MemoryMappedFileAccess.Read);

buf = new byte[view.Length];
view.ReadExactly(buf);
```

O que importa aqui:

1. **`Global\HWiNFO_SENS_SM2`** é o nome do mural. O HWiNFO cria, eu só procuro por ele.
2. **`Read`** quer dizer que eu só leio. Meu programa não tem como estragar os dados do HWiNFO.
3. **`using`** fecha tudo no final. Eu abro e fecho a cada leitura, porque segurar esse bloco aberto impediria o HWiNFO de recriá-lo quando reiniciasse.

Só que o que vem de lá não é texto. É uma fileira de bytes, e você precisa saber em que posição começa cada coisa. Para cada sensor, é assim que eu separo:

```csharp {filename="HwInfo.cs"}
var name  = Str(e.Slice(12, 128), false);   // nome do sensor
var unit  = Str(e.Slice(444, 16), true);    // unidade: °C, W, RPM...
var valor = BinaryPrimitives.ReadDoubleLittleEndian(e[284..]);
```

*(Dei uma enxugada para caber aqui. O código completo também trata a versão antiga do formato.)*

É como uma ficha de papel com os campos sempre no mesmo lugar: o nome começa na posição 12, o valor na 284, a unidade na 444. Se você errar a posição, o programa não reclama. Ele só lê lixo.

Por isso, antes de tudo, eu confiro a assinatura:

```csharp {filename="HwInfo.cs"}
const uint Active = 0x53695748; // "HWiS"

if (m.Length < 44 || U32(m, 0) != Active) return null;
```

Os quatro primeiros bytes têm que formar "HWiS". Se não formarem, o compartilhamento está desligado e eu nem tento ler o resto.

---

## Número velho é pior que número nenhum

Se o HWiNFO travar, a última leitura continua lá na memória. O app mostraria 53 °C para sempre, com a maior tranquilidade, enquanto o processador fritava.

Então toda leitura tem prazo de validade:

```csharp {filename="HwInfo.cs"}
public static bool Fresh(long poll, int periodMs, long nowUnix)
    => Math.Abs(nowUnix - poll) <= Math.Max(15, periodMs * 4 / 1000);
```

O HWiNFO anota a hora de cada atualização. Eu comparo com a hora atual e, se passou de uns 15 segundos, jogo fora e aviso na tela que parou.

**Um monitor que mostra dado errado com confiança é pior do que não ter monitor.**

---

## Mandando para o celular

O serviço fica rodando no Windows. A preocupação aqui era ele não virar mais um programa pesando no computador que devia vigiar. Esta é a conta de quanto ele espera entre uma leitura e outra, em segundos:

```csharp {filename="Monitor.cs"}
power.Pending is not null ? 1 : Volatile.Read(ref _viewers) > 0 ? 2 : 15
```

Lendo da esquerda para a direita: se tem um desligamento em contagem, 1 segundo. Se tem alguém com a tela aberta, 2. Se não tem ninguém olhando, 15.

Do lado do celular, a página abre uma conexão e fica ouvindo:

```javascript {filename="app.js"}
es = new EventSource('/api/ao-vivo');

es.addEventListener('leitura', e => {
  ler(JSON.parse(e.data));
});
```

Isso se chama **Server-Sent Events**. Em vez de o celular perguntar "e agora?" a cada segundo, o PC avisa quando tem número novo. Existe WebSocket para isso também, mas ele serve para conversa nos dois sentidos. Aqui só um lado fala, então o mais simples resolve.

---

## O PC em 3D

Até aqui já funcionava. Uma lista com quatro números resolvia o problema.

Mas aí não seria o *meu* PC.

![O interior do PC de verdade, com ventoinhas vermelhas, water cooler com tela e um carrinho branco em cima da placa de vídeo](/imagens/posts/meu-pc-no-celular/pc-real.jpg)

O modelo é desenhado com [three.js](https://threejs.org), uma biblioteca de 3D para navegador. Tem as nove ventoinhas, as mangueiras, a tela redonda do water cooler e o carrinho em cima da placa de vídeo. Sem o carrinho não era ele.

Um toque e as peças se separam. No de verdade eu não recomendo.

![O PC em 3D com as peças separadas](/imagens/posts/meu-pc-no-celular/app-desmontado.jpg)

No modo calor, cada peça ganha uma cor conforme a temperatura. A regra é uma tabela:

```javascript {filename="cena.js"}
const RAMPA = [
  [25, '#2f55ff'],  // azul
  [45, '#8b3dff'],  // roxo
  [60, '#ff3d9a'],  // rosa
  [75, '#ff5a1f'],  // laranja
  [90, '#ffc21f'],  // amarelo
];
```

Entre um degrau e outro, a cor é misturada na proporção. Uma peça a 52 °C fica no meio do caminho entre o roxo e o rosa. Você bate o olho e sabe quem está esquentando, sem ler nenhum número.

---

## O bug da letra "d"

No primeiro teste com os sensores de verdade apareceu tudo: processador, SSD, memória. Menos a placa de vídeo, que ocupa meio gabinete.

O motivo: eu procurava um grupo de sensores começando com `GPU`. O HWiNFO chama a minha de `dGPU`, com um "d" de dedicada, para separar da `iGPU`, que é o vídeo integrado de alguns processadores.

A correção:

```csharp {filename="Snapshot.cs"}
[GeneratedRegex(@"^[di]?GPU \[#\d+\]: ([^:]+)")]
```

O `[di]?` significa "pode ter um d ou um i antes, ou nada". Cinco caracteres, e a placa de vídeo passou a existir.

Aproveitei e criei um teste automático com o nome exato que o HWiNFO usa aqui. Se alguém quebrar isso de novo, e esse alguém vai ser eu, o teste acusa.

---

## E a segurança?

O app também tem botões de suspender e desligar o PC. Aí a conversa muda, porque quem abrir a página pode desligar o meu computador. Coloquei algumas travas:

- **Só rede local.** Pedido vindo de endereço da internet é recusado.
- **Código de pareamento.** Celular novo precisa de um código de 8 números que só aparece na tela do PC, serve uma vez e vence em 10 minutos.
- **Limite de tentativas.** Errou cinco vezes, o código muda e tem que esperar um minuto.
- **Confirmação.** Desligar pede confirmação e ainda dá 10 segundos para cancelar.

O que ele **não** tem é criptografia na conexão dentro de casa. Para o meu Wi-Fi eu aceito o risco. Abrir isso para a internet, do jeito que está, eu não abriria.

---

## O que ele não faz

- **Não mostra a rotação de todas as ventoinhas.** São nove, e a placa-mãe só me informa duas. As outras giram no 3D, mas sem número. Eu podia inventar um valor bonito ali e ninguém ia perceber. Eu ia.
- **Não funciona sem o HWiNFO aberto.** Ele é a fonte de tudo.
- **Não contorna o limite da versão grátis.** Segundo relatos no fórum deles, ela desliga o compartilhamento depois de algumas horas. Quando acontece, o app avisa e eu ligo de novo.

---

## Resumo

- **O HWiNFO mede**, e eu não reinventei essa parte.
- **Um serviço em C#** lê a memória compartilhada e joga fora o que estiver velho.
- **Server-Sent Events** levam os números para o celular pelo Wi-Fi de casa.
- **three.js** desenha o PC e pinta cada peça pela temperatura.
- **Nada sai de casa:** sem nuvem, sem conta, sem banco de dados.

Valeu a pena? Meu processador estava a 53 °C e a placa de vídeo a 52. Ou seja, estava tudo bem, e já estava tudo bem antes. A diferença é que agora eu sei.

O app abre e diz, em letras grandes: *Tudo em ordem*.

Ele está falando do PC.
