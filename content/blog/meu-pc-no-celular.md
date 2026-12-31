---
title: "Meu PC agora mora no meu celular"
date: 2026-12-31T00:10:00-03:00
description: "Uma noite de insônia, o HWiNFO e um app que mostra meu computador em 3D, com a temperatura de cada peça ao vivo."
tags:
  - Programação
  - Hardware
  - C#
  - Pessoal
featured: false
images: ["/imagens/posts/meu-pc-no-celular/capa.jpg"]
imageZoom: true
---

Esses dias eu tava com insônia e resolvi testar uma ideia.

Gente normal, quando não dorme, conta carneirinho. Eu fiquei pensando em quantos graus estava o meu processador.

A ideia era simples de falar: abrir o celular e ver o meu PC. Não uma tabela com números. O meu PC mesmo, em 3D, com as minhas ventoinhas vermelhas, e a temperatura em cima de cada peça.

Eu tinha visto no X o painel que o [@KokeVFX](https://x.com/KokeVFX) fez para o computador dele e aquilo não saiu da minha cabeça. Aí não teve jeito.

![As telas do app: o PC em 3D no modo calor, com as abas de processador e placa de vídeo atrás](/imagens/posts/meu-pc-no-celular/app-telas.jpg)

Se você não entende nada de programação, pode ler tranquilo. Toda vez que eu mostrar código, explico logo depois em português de gente.

---

## Alguém já sabia a temperatura

Dentro do seu computador tem um monte de sensor. No processador, na placa de vídeo, no SSD, na placa-mãe. Eles medem o tempo todo. Só não contam pra ninguém.

Quem conta é um programa chamado HWiNFO. Eu já tinha ele instalado.

![Resumo do sistema no HWiNFO: Ryzen 7 5700X3D, placa-mãe ASUS TUF B550M-PLUS e RTX 5070](/imagens/posts/meu-pc-no-celular/hwinfo-resumo.jpg)

*O raio-x do meu PC no HWiNFO. Bonito não é. Mas não mente.*

E tem a janela de sensores, que é onde mora o que eu queria:

![Janela de sensores do HWiNFO, com uma lista longa de leituras do processador e da memória](/imagens/posts/meu-pc-no-celular/hwinfo-sensores.jpg)

*Isso é só o começo da lista. Ela continua por muito tempo.*

Eu podia escrever um programa para falar direto com cada sensor. Seria refazer, pior, uma coisa que já existe e funciona.

Então a pergunta deixou de ser "como eu leio a temperatura?" e virou "como eu pego isso do HWiNFO?".

---

## O mural de recados

O HWiNFO tem uma opção chamada *Shared Memory Support*. Com ela ligada, ele escreve todas as leituras num pedaço da memória do Windows que outros programas também podem ler.

Pensa num mural de recados no corredor do prédio. O HWiNFO vai lá e prega os números. Quem passar, lê. Ninguém precisa bater na porta de ninguém.

O meu programa é o vizinho curioso:

```csharp {filename="HwInfo.cs"}
using var map = MemoryMappedFile.OpenExisting(
    @"Global\HWiNFO_SENS_SM2", MemoryMappedFileRights.Read);
using var view = map.CreateViewStream(0, 0, MemoryMappedFileAccess.Read);

buf = new byte[view.Length];
view.ReadExactly(buf);
```

**Em português:** abre o mural, só para leitura, e copia tudo que está escrito nele.

O problema é que o que vem de lá não é texto. É uma fileira de bytes. Você precisa saber em que posição começa cada coisa: aqui o nome do sensor, ali a unidade, mais adiante o valor.

```csharp {filename="HwInfo.cs"}
const uint Active = 0x53695748; // "HWiS"

if (m.Length < 44 || U32(m, 0) != Active) return null;
```

Os quatro primeiros bytes são uma assinatura. Se ela não estiver lá, o HWiNFO não está compartilhando nada e eu nem tento ler o resto.

---

## Número velho é mentira

Teve um detalhe que me incomodou.

E se o HWiNFO travar? O último número continua lá no mural. O app ia mostrar 53 °C para sempre, com a maior tranquilidade, enquanto o processador fritava.

Então toda leitura tem hora. Se ficou velha, o app não mostra:

```csharp {filename="HwInfo.cs"}
/// Leitura velha não é mostrada como se fosse atual.
public static bool Fresh(long poll, int periodMs, long nowUnix)
    => Math.Abs(nowUnix - poll) <= Math.Max(15, periodMs * 4 / 1000);
```

**Em português:** se o recado tem mais de uns 15 segundos, joga fora e avisa que parou.

Prefiro um app que admite que não sabe a um que chuta com confiança. Aliás, prefiro isso em gente também.

---

## Do PC para o celular

Com os números na mão, faltava levar até o celular. O caminho ficou assim:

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
celular
```

O serviço liga junto com o Windows e fica quieto. Se tem alguém olhando, ele lê a cada 2 segundos. Se não tem ninguém, a cada 15:

```csharp {filename="Monitor.cs"}
var espera = temAlguemOlhando ? 2 : 15; // segundos
```

*(No código de verdade essa linha é mais feia. A lógica é essa.)*

Não fazia sentido criar um programa para vigiar o computador e ele mesmo virar motivo para o computador esquentar.

E o celular não fica perguntando "e agora? e agora? e agora?". Ele abre uma conexão e o PC vai mandando:

```javascript {filename="app.js"}
es = new EventSource('/api/ao-vivo');

es.addEventListener('leitura', e => {
  ler(JSON.parse(e.data));
});
```

**Em português:** é a diferença entre ligar para a pizzaria de cinco em cinco minutos e esperar o motoboy tocar a campainha.

---

## A parte em que eu exagerei

Até aqui já funcionava. Uma lista com quatro números resolvia.

Mas aí não seria o *meu* PC.

![O interior do PC de verdade, com ventoinhas vermelhas, water cooler com tela e um carrinho branco em cima da placa de vídeo](/imagens/posts/meu-pc-no-celular/pc-real.jpg)

*O de verdade. Repara no carrinho em cima da placa de vídeo.*

O modelo 3D foi montado peça por peça com [three.js](https://threejs.org), que é uma biblioteca para desenhar em 3D no navegador. As nove ventoinhas, as mangueiras, a tela redonda do water cooler. E o carrinho, claro. Sem o carrinho não era ele.

![O PC em 3D com as peças separadas](/imagens/posts/meu-pc-no-celular/app-desmontado.jpg)

*Um toque e ele se desmonta. No de verdade eu não recomendo.*

No modo calor, cada peça muda de cor conforme a temperatura:

```javascript {filename="cena.js"}
const RAMPA = [
  [25, '#2f55ff'],  // frio: azul
  [45, '#8b3dff'],  // roxo
  [60, '#ff3d9a'],  // rosa
  [75, '#ff5a1f'],  // laranja
  [90, '#ffc21f'],  // corre
];
```

Entre um número e outro, a cor vai misturando. Você bate o olho e sabe quem está sofrendo, sem ler nada.

---

## O erro bobo

No primeiro teste com os sensores de verdade apareceu tudo. Processador, SSD, memória.

Menos a placa de vídeo.

Justo ela, que ocupa meio gabinete. Para o meu app, ela não existia.

O motivo: eu procurava um nome começando com `GPU`. O HWiNFO chama a minha de `dGPU`, com um "d" na frente, de dedicada.

Uma letra.

É sempre uma letra.

---

## E a segurança?

O app também tem botões de suspender e desligar o PC. Aí a conversa muda, porque ninguém quer o vizinho desligando seu computador no meio da partida.

Então coloquei algumas travas:

- **Só funciona na rede de casa.** Pedido vindo da internet é recusado.
- **Celular novo precisa de um código de 8 números**, que só aparece na tela do próprio PC, serve uma vez e vence em 10 minutos.
- **Errou cinco vezes, espera um minuto.**
- **Desligar pede confirmação** e ainda dá 10 segundos para se arrepender.

```csharp {filename="Auth.cs"}
if (++_fails >= 5) { NewCode(); _lockEnd = _now().AddMinutes(1); }
return (null, "Código incorreto. Confira na tela do PC.");
```

Não é um cofre de banco. A conexão dentro de casa não é criptografada, por exemplo, e por isso eu não abriria isso para a internet. Para o que eu preciso, está bom.

---

## O que ele não faz

Das nove ventoinhas, a placa-mãe só me informa a rotação de duas. As outras giram no 3D, mas sem número. Eu podia inventar um valor bonito ali e ninguém ia perceber.

Eu ia.

E a versão grátis do HWiNFO, segundo relatos no fórum deles, desliga o compartilhamento depois de algumas horas. Quando isso acontece, o app avisa e eu ligo de novo. Dá para viver.

---

## Valeu a pena?

Deixa eu fazer a conta.

Meu processador estava a 53 °C. A placa de vídeo, a 52. Ou seja, estava tudo bem. Estava tudo bem antes também. A única diferença é que agora eu sei.

Construí um jeito de vigiar uma máquina que não estava precisando de nada, para olhar num celular que eu já olho demais.

O app abre e diz, em letras grandes: *Tudo em ordem*.

Ele está falando do PC.
