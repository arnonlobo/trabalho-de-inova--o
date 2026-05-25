# Painel de Validação SVM

Aplicação simples para rodar em VPS com persistência em JSON.

## Como rodar

```bash
npm start
```

Depois acesse:

```text
http://IP_DA_VPS:3000
```

O arquivo `db.json` é criado automaticamente no primeiro acesso pelo navegador e guarda as edições dos pontos.

## Campos editáveis

- Ponto / endereço
- Latitude e longitude
- Link do Street View
- Justificativa
- Nome de quem editou
- Status OK
- Nome de quem conferiu

## Preview do Street View

A prévia usa um iframe público do Google Maps a partir da latitude e longitude. Para usar imagem estática oficial do Street View seria necessário configurar uma API key do Google Street View Static API.
