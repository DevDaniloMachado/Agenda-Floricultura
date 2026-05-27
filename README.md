# Agenda Criativa Flores

Aplicativo desktop offline para floriculturas organizarem eventos, produção, estoque, checklist, histórico e relatórios.

## Como executar

```bash
npm install
npm run dev
```

O modo desenvolvimento abre a janela do Electron e também mantém a interface disponível em `http://127.0.0.1:5173`.

## Como gerar build web

```bash
npm run build
```

## Dados locais

No aplicativo desktop, os dados são salvos localmente na pasta de dados do Electron, no arquivo `agenda-criativa-flores.json`. O botão **Backup local** gera cópias locais do banco. Não há Firebase, login online, APIs externas ou dependência de internet para usar o sistema depois de instalado.
