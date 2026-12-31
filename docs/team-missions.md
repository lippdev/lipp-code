# Missões em equipe no Lipp Code

## Primeira missão

1. Abra **Bots** pelo ícone de organograma na barra lateral ou por **Settings → Lipp Code → Bots → Gerenciar bots**.
2. Crie o Chief of Staff e um especialista. Se quiser usar o modelo padrão do projeto, deixe os dois campos de provedor e modelo vazios. Para escolher um modelo, informe o ID da instância e o ID do modelo que o T3 reconhece.
3. Em **Projetos**, selecione o coordenador, marque os projetos e escolha **Pode chamar outros bots** em cada um. Descreva as responsabilidades e salve. Para o especialista, marque os mesmos projetos e escolha **Recebe e responde aos colegas**. O acesso inicial permite receber apenas missões suas.
4. Em **Missões**, escolha o coordenador, descreva uma entrega e marque os projetos. Para garantir uma segunda opinião, escolha um revisor comum aos projetos. Confira o número máximo de turnos antes de iniciar.
5. Acompanhe **Atividade**. Cada projeto recebe uma execução separada. Se o T3 pedir aprovação, abra a conversa correspondente, resolva a solicitação no T3 e use **Enviar continuação** quando o turno tiver terminado.

### Como os bots conversam

- **Individual** faz um turno. **Revisão em três turnos** passa a entrega do responsável ao revisor e devolve o parecer ao responsável para consolidar o resultado.
- Sem revisor fixo, um coordenador pode pedir ajuda pelo campo estruturado `requests`. Cada pedido e cada resposta entram no histórico. O motor bloqueia destinatários sem acesso, ciclos na cadeia e turnos além do limite. A conversa automática depende do suporte do provedor à saída estruturada do T3. Escolher um revisor fixo também funciona com respostas de texto.
- O projeto vem do ID registrado no T3. A hierarquia orienta o coordenador. Cada participante precisa estar autorizado naquele projeto. O controle de comunicação abrange o encaminhamento feito pelo Lipp Code. Permissões de arquivos, comandos e outros recursos seguem o T3 e o provedor.
- Cada missão usa os perfis e permissões vigentes ao entrar na fila. Para alterar uma missão já enviada, cancele as etapas pendentes antes de criar outra. **Parar após o turno** evita novas chamadas. Para parar o trabalho atual, use o controle nativo do T3.
- Uma missão pode incluir até 32 projetos. Até três rodam simultaneamente e o restante aguarda na fila. Projetos com a mesma chave `lane` compartilham uma fila com prioridade alta, normal ou baixa. A execução que já está rodando mantém sua vez. Configure a mesma chave quando dois projetos compartilham o mesmo checkout.
- As conversas de execução são separadas por projeto, bot, modelo e opção de worktree. O vínculo manual do perfil continua disponível. Uma worktree nova parte de `HEAD` e não inclui alterações sem commit. Cada bot tem sua própria cópia. Para revisar alterações em outra cópia, informe o commit ou o caminho da entrega no pedido.
- **Memória** envia as notas compartilhadas aos participantes do projeto e as individuais ao bot selecionado em cada turno. **Usar contexto novo** deixa as conversas antigas no T3 e abre uma nova na próxima missão. Apague as notas separadamente para deixar de enviá-las. Nunca registre chaves ou credenciais nas notas.

### Incluir um novo projeto

Abra uma conversa local já salva no projeto. Em **Bots → Projetos → Não encontrou o projeto aberto?**, confirme o nome e escolha **Incluir projeto aberto**. O serviço consulta a CLI com zero mensagens e usa o ID devolvido pelo T3. Marque o projeto nos perfis desejados e salve. Novos projetos recebem fila independente por padrão.

## Serviço local no Windows

Use o T3 Code Beta com o [comando oficial de host](https://t3.codes/docs/outside-agents), Node 20 ou superior e o frontend desktop deste fork já instalado. O serviço usa o `t3.cmd` do usuário local. Não exige token de API adicional. Somente o aplicativo desktop tem o cliente de missões.

Na primeira instalação, prepare um arquivo JSON **fora do repositório** com o ID local informado por `t3_environment_read` e os projetos autorizados de `t3_project_list`. A lista pode começar vazia. Troque os nomes de exemplo pelos IDs reais.

```json
{
  "environmentId": "local-environment-id",
  "projects": [
    { "id": "project-id", "title": "Exemplo", "lane": "repo-a" }
  ]
}
```

A partir da raiz do fork, instale o serviço após gerar o frontend desktop.

```sh
node tools/teams/start.mjs --catalog "C:\caminho\catalog.json"
```

Para um terminal que encerra processos filhos ao sair, use `--foreground` e mantenha o processo aberto. Para atualizar os arquivos do serviço com o catálogo existente, rode `node tools/teams/start.mjs` sem `--catalog`.

- Após reiniciar o Windows ou gerar o frontend de novo, execute `%LOCALAPPDATA%\LippCode\Teams\Iniciar.cmd`. Isso também refaz a conexão com a pasta do frontend. Use **Reconectar** no painel.
- `Parar.cmd` encerra o serviço quando a fila estiver livre. O serviço não registra tarefas agendadas nem inicia automaticamente com o Windows.
- A conexão aceita apenas a origem do T3 Desktop em `127.0.0.1` e exige uma credencial local gerada a cada inicialização. Mantenha privadas a pasta do serviço e a cópia do frontend. Não compartilhe os arquivos `connection.json` e `lipp-teams.json`.
- Em `%LOCALAPPDATA%\LippCode\Teams`, `catalog.json` guarda os projetos. `history.json` guarda as 100 missões mais recentes, conversas vinculadas e notas em texto local. As exportações de configurações incluem os perfis e suas atribuições. O histórico do serviço fica fora dessas exportações.
- Reiniciar o serviço marca missões em aberto como interrompidas. Ele não repete chamadas sem sua intervenção. Confira no T3 se um turno continuou antes de reenviar uma solicitação.
