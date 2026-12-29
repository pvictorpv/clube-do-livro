# Ex Libris — Clube do Livro

Aplicação web minimalista (com modos **claro** e **escuro**) para organizar um ou mais clubes do livro em família, entre amigos ou no trabalho.

## Recursos principais

- **Multi-clube escalável:** crie quantos clubes quiser, cada um com código de convite próprio, tema de encadernação, membros, administradores, rodízio e regras independentes.
- **Acesso com Google + E-mail de lembretes:** login rápido com conta Google e campo configurável de e-mail para receber os lembretes do clube.
- **Rodízio mensal configurável:** fila ordenada de quem escolhe o livro a cada mês, com reordenação e troca de vez pelos administradores.
- **Livro do mês e reunião de debate:** busca automática de capa, autor, páginas e sinopse (Google Books / Open Library) + agendamento da reunião com botões **Google Agenda** e download `.ics`.
- **Avaliação sem spoilers:** nota de 1 a 5 estrelas, breve avaliação e ao menos uma passagem marcante (com página/capítulo opcional). As avaliações dos demais membros só são reveladas após o envio da própria avaliação.
- **Campos customizáveis por clube:** cada clube já nasce com *Primeiras impressões*, *Nota (1 a 5)*, *Breve avaliação* e *Passagens marcantes*, e administradores podem criar novos campos, alterar obrigatoriedade, reordenar ou arquivar campos sem perder histórico.
- **Acervo & Estatísticas:** ranking dos livros mais bem avaliados, média geral, total lido no ano e mural de passagens marcantes.
- **Lembretes por e-mail (máx. 2 por ciclo):**
  1. **Metade do período:** enviado apenas para quem ainda não cadastrou nada no ciclo.
  2. **Perto do fim do prazo:** enviado apenas para quem ainda não enviou a avaliação final.
  Ambos incluem mensagem de incentivo e o resumo de quem já contribuiu, com proteção anti-duplicidade e atalho opcional de 1 clique para WhatsApp.

## Desenvolvimento local

Copie `firebase-applet-config.example.json` para `firebase-applet-config.json` e preencha com as credenciais do seu Firebase Web App:

```bash
cp firebase-applet-config.example.json firebase-applet-config.json
bun install
bun run build
npm start
```

Para desenvolvimento com hot-reload do frontend:

```bash
npm start     # servidor Express em http://localhost:8080
bun run dev   # frontend Vite em http://localhost:5173 (proxy /api -> 8080)
```

## Configuração de envio gratuito de e-mails

Veja [`.env.example`](.env.example). O servidor suporta:
- **Gmail SMTP** (conta Gmail + *Senha de App* — até ~500 e-mails/dia sem domínio próprio);
- **Brevo API** (até 300 e-mails/dia no plano gratuito);
- **Modo Prévia/Simulação** automático quando nenhuma credencial de e-mail está definida.
