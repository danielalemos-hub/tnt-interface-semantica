# Interface de exploração semântica de Trajetos Narrativos Temáticos (TNTs)

**Versão 1.0 — Dezembro de 2026**

## Apresentação

Este protótipo experimental tem como propósito demonstrar o potencial das tecnologias da Web Semântica para a recuperação, exploração, visualização e disseminação de informações em Trajetos Narrativos Temáticos (TNTs), construídos a partir de objetos culturais digitais.

A aplicação apresenta o trajeto narrativo **Cinema e memória da Primeira Guerra Mundial**, desenvolvido a partir de objetos culturais digitais disponibilizados pela plataforma Europeana.

## Acesso à interface

Endereço previsto para acesso público:

https://danielalemos-hub.github.io/tnt-interface-semantica/

A utilização da interface é gratuita e não requer instalação de software, cadastro ou chave de API.

## Dimensão do trajeto narrativo

- 11 objetos culturais digitais;
- 11 interpretações curatoriais;
- 39 articulações narrativo-curatoriais;
- 9 tipos de articulação utilizados.

## Orientações de uso

### Visão geral

Conheça o propósito do trajeto narrativo, sua questão norteadora, justificativa, critérios de inclusão dos objetos culturais e contextualização temática.

### Objetos culturais

Explore os objetos que integram a narrativa por meio da navegação sequencial ou da busca e seleção de objetos.

Consulte seus metadados, interpretações curatoriais, identificadores semânticos, informações sobre direitos e links para os recursos digitais originais.

### Articulações narrativo-curatoriais

Explore as relações estabelecidas pela curadoria entre os objetos culturais.

Utilize os filtros disponíveis para recuperar articulações associadas a um objeto, a um par de objetos ou a determinado tipo de articulação.

Consulte as justificativas curatoriais e as informações de proveniência que fundamentam essas relações.

### Visualização em grafos

A interface oferece dois modos complementares de visualização:

- **Grafo simplificado:** apresenta os objetos culturais e as articulações estabelecidas entre eles, favorecendo a compreensão das conexões narrativas.
- **Grafo expandido:** explicita entidades e propriedades do modelo ontológico, permitindo explorar a estrutura semântica das articulações, seus tipos e sua vinculação à narrativa.

Utilize os filtros para delimitar o contexto de exploração. Selecione os elementos do grafo para consultar suas informações e, quando necessário, reorganize manualmente os nós para facilitar a leitura.

### Exploração semântica e proveniência

Explore os conceitos dos vocabulários controlados representados em SKOS e as informações de autoria e derivação representadas com PROV-O.

A interface permite consultar as fontes que fundamentam as interpretações e articulações curatoriais, bem como explorar parte dessas relações em grafos específicos de proveniência.

### Sobre o protótipo

Consulte a fundamentação científica, a arquitetura tecnológica, os procedimentos de avaliação, os materiais complementares da pesquisa e os créditos institucionais.

## Usuários potenciais

O protótipo destina-se potencialmente a pesquisadores, curadores, profissionais da informação, educadores, estudantes e demais interessados na exploração de acervos culturais digitais e na representação semântica do conhecimento.

## Arquitetura tecnológica

O protótipo adota uma arquitetura de processamento prévio dos dados e publicação estática na Web.

| Camada | Tecnologias |
|---|---|
| Representação do conhecimento | RDF, OWL e Turtle |
| Vocabulários controlados | SKOS |
| Proveniência | PROV-O |
| Recuperação e processamento | Python 3.14.6, RDFLib 7.1.4 e SPARQL |
| Dados estruturados derivados | JSON |
| Interface e interatividade | HTML, CSS e JavaScript |
| Visualização de grafos | Cytoscape.js 3.30.4 |
| Testes automatizados | pytest 8.3.4 |
| Desenvolvimento assistido por IA | OpenCode e GPT-5.4 mini |
| Disseminação na Web | GitHub e GitHub Pages |

A base de conhecimento RDF é processada previamente, gerando arquivos JSON utilizados pela interface. As operações de busca, filtragem, navegação e visualização são realizadas no navegador.

O funcionamento da aplicação publicada não depende de um servidor GraphDB, de um ambiente Python ou de chamadas a modelos de linguagem em tempo de execução.

## Papel da Inteligência Artificial Generativa

O desenvolvimento do protótipo foi realizado com o auxílio do agente de IA OpenCode, utilizando o modelo GPT-5.4 mini, sob supervisão e validação humana.

A atuação da IA concentrou-se no processo de desenvolvimento do software. A recuperação da informação ocorre por mecanismos determinísticos, fundamentados nos dados derivados da base RDF, sem geração automática de conteúdo curatorial durante a utilização da interface.

## Avaliação e limitações

O processo de avaliação contemplou testes automatizados, testes funcionais no navegador, inspeção humana e auditoria de rastreabilidade entre questões de competência, base RDF, pipeline de processamento e interface.

A auditoria classificou como atendidas as 13 questões de competência aplicáveis ao protótipo. A QC6 não foi demonstrada empiricamente, uma vez que requer narrativas distintas e o recorte experimental contém apenas um TNT.

O protótipo apresenta limitações relacionadas à legibilidade de alguns grafos e à representação gráfica parcial da proveniência.

Os resultados referem-se ao recorte experimental adotado e não constituem validação lógica exaustiva da ontologia ou avaliação sistemática com usuários.

## Materiais científicos complementares

Ontologia, dados RDF, vocabulários controlados e consultas SPARQL da pesquisa:

https://github.com/CientistaSemNome/tnt-materials

Interface complementar de exploração curatorial, desenvolvida a partir de planilhas e documentos curatoriais:

https://danielalemos-hub.github.io/tnt-interface-curatorial/

## Créditos científicos e institucionais

**Concepção e desenvolvimento:** Daniela Lucas da Silva Lemos.

**Pesquisa e fundamentação científico-conceitual:** Daniela Lucas da Silva Lemos e Matheus Bono Canuto.

**Supervisão de pós-doutorado:** Renato Rocha Souza — Universidade de Viena.

**Vinculação institucional:** Universidade Federal do Espírito Santo (UFES).

**Apoio financeiro:** Fundação de Amparo à Pesquisa e Inovação do Espírito Santo (FAPES) — Termo de Outorga nº 1129/2025.

![FAPES e Governo do Estado do Espírito Santo](assets/fapes-goves.webp)
