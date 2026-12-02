# @duraxis/nestjs

Integração oficial entre Duraxis e NestJS. O pacote gerencia conexões, expõe banco/ORM por
injeção, cria repositórios por feature e aplica transações declarativas a providers.

## Instalação

```bash
pnpm add @duraxis/nestjs @duraxis/orm @duraxis/core @duraxis/storage-memory
npm install @duraxis/nestjs @duraxis/orm @duraxis/core @duraxis/storage-memory
yarn add @duraxis/nestjs @duraxis/orm @duraxis/core @duraxis/storage-memory
```

O consumidor também deve ter `@nestjs/common` e `@nestjs/core` 10 ou 11, além dos peers normais
do Nest (`reflect-metadata` e `rxjs`). Importe `reflect-metadata` no bootstrap e habilite decorators
e emissão de metadados no TypeScript.

## `forRoot` e `forFeature`

```ts
import "reflect-metadata";
import { Injectable, Module } from "@nestjs/common";
import { Column, Entity, PrimaryKey, type Repository } from "@duraxis/orm";
import { DuraxisModule, InjectDuraxisRepository, Transactional } from "@duraxis/nestjs";
import { MemoryStorageDriver } from "@duraxis/storage-memory";

@Entity("users")
class User {
  @PrimaryKey()
  id!: string;

  @Column({ type: "string", required: true })
  email!: string;
}

@Injectable()
class UserService {
  constructor(@InjectDuraxisRepository(User) private readonly users: Repository<User>) {}

  @Transactional()
  async create(id: string, email: string): Promise<void> {
    await this.users.insert({ id, email });
  }
}

@Module({
  imports: [
    DuraxisModule.forRoot({
      driver: new MemoryStorageDriver(),
      entities: [User],
      schema: { mode: "create" },
    }),
    DuraxisModule.forFeature([User]),
  ],
  providers: [UserService],
})
export class AppModule {}
```

`forRoot` cria uma conexão global. `forFeature([Entity])` disponibiliza os repositórios somente
no módulo da feature. Conexões nomeadas usam o mesmo nome em `forRoot`, `forFeature` e nos
decorators de injeção.

## `forRootAsync` e `autoLoadEntities`

```ts
DuraxisModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: async (config: ConfigService) => ({
    driver: await createDriver(config),
    autoLoadEntities: true,
    schema: { mode: "create" },
  }),
});
```

Com `autoLoadEntities: true`, entidades declaradas por `forFeature` para a mesma conexão são
agregadas durante a inicialização. Sem essa
opção, elas também devem constar em `entities` no root.

## Injeção e transações

As APIs públicas incluem `InjectDuraxisRepository`, `InjectDuraxisOrm`,
`InjectDuraxisDatabase`, `InjectDuraxisTransactionManager` e seus geradores de token.

`@Transactional()` funciona automaticamente em classes registradas no array `providers` de
`@Module()`. Use apenas `forFeature([Entity])` para disponibilizar os repositórios; nenhum registro
transacional adicional é necessário. A instância criada pelo Nest mantém sua identidade e injeção
de dependências. Chamadas por controllers, outros serviços e `this.metodo()` passam pelo mesmo
limite transacional, inclusive em providers singleton, transient e request-scoped.

O decorator também pode ser aplicado à classe. Metadados de classe são herdados e as opções do
método prevalecem sobre as da classe. Métodos herdados preservam seus decorators; ao substituir
um método com decorator de método em uma subclasse, reaplique o decorator na nova implementação.
Métodos transacionais devem retornar `Promise`. A API
implementa propagação `REQUIRED`, `REQUIRES_NEW`, `SUPPORTS`, `MANDATORY`, `NOT_SUPPORTED` e
`NEVER`; `NESTED`, timeout e níveis além de `DEFAULT`/`SNAPSHOT` são rejeitados. `readOnly`,
`rollbackFor` e `noRollbackFor` também estão disponíveis.

Para conexões nomeadas, declare `@Transactional({ connectionName: "primary" })` no método ou na
classe e use o mesmo nome na injeção do repositório. Sem essa opção, a conexão é `default`;
`forFeature([Entity], "primary")` não altera a conexão padrão do decorator.

Uma exceção que sai de um limite `REQUIRED` participante marca a transação compartilhada como
rollback-only, salvo exclusão pelas regras de rollback. Capturá-la no chamador não remove essa
marca. Uma exceção capturada inteiramente dentro de um único método não chega ao gerenciador.
`noRollbackFor` permite commit somente para erros correspondentes e nunca anula rollback-only.

### Inicialização e limites

A ligação com o gerenciador usa injeção de propriedade do Nest antes dos hooks de inicialização.
Chamadas a métodos transacionais em `onModuleInit` e `onApplicationBootstrap` são suportadas,
inclusive antes de `app.init()` quando o provider já terminou a injeção. Hooks não são incluídos
implicitamente pelo decorator de classe; podem receber `@Transactional()` explicitamente.

Não execute trabalho transacional em construtores ou inicializadores de campos. Antes da injeção,
métodos já decorados lançam `TransactionalProviderNotReadyError`; novos métodos/overrides de uma
subclasse com apenas metadados de classe herdados e funções de instância só recebem wrappers
ao terminar a construção. Essas chamadas durante a construção podem escapar da interceptação.
Não há promessa de interceptação completa durante a construção, nem garantia de disponibilidade
do gerenciador em factories de inicialização ou construtores de outros providers.

Use providers de classe (`providers: [Service]` ou `useClass`). Instâncias criadas manualmente,
`useValue` e resultados de `useFactory` não recebem injeção de propriedades do Nest; métodos
decorados falham explicitamente quando invocados sem essa ligação. Nessas instâncias, novos
métodos/overrides de subclasses com apenas metadados de classe herdados e funções de instância
permanecem sem wrappers e podem escapar da interceptação. Getters, setters, métodos
estáticos e substituição de métodos após a injeção não são suportados. Ao desligar, o gerenciador
aguarda transações em andamento e rejeita novas transações; depois de remover a conexão, chamadas
decoradas falham com `TransactionManagerNotFoundError`.

Os métodos de fechamento da conexão e os hooks Duraxis rejeitam falhas de cleanup. No Nest 12,
`app.close()` conclui o shutdown e o framework registra os erros rejeitados pelos hooks no logger;
portanto, a resolução de `app.close()` não comprova que o storage fechou sem erro. Monitore esses
registros e aguarde o fechamento explícito de recursos que você gerencia diretamente.

A aplicação, seus testes e a integração Duraxis devem resolver a mesma instalação de
`@nestjs/common` e `@nestjs/core`. Alinhe também `@nestjs/testing` para que os tokens de injeção
pertençam ao mesmo runtime.

Declare serviços em `providers` do módulo consumidor e registre entidades com `forFeature`.
Para conexões nomeadas, explicite `connectionName` no decorator transacional. Chamadas por
`this` aplicam as opções do método interno, inclusive propagação e regras de rollback.

See [distributed concurrency](../../docs/distributed-concurrency.md) for transaction lifecycle and ownership details.

Transações declarativas dependem de metadados e inicialização do Nest; o pacote não é marcado
como livre de efeitos colaterais. Ele não adiciona coordenação distribuída. Requer Node.js
24.15.0+.

## Migration deployment

Run `duraxis migrate:up` in a deployment job before starting NestJS, then use
`schema: { mode: "validate" }` (or opt-in `validate-managed`) in your connection
options. See the [CLI guide](../cli/README.md). Migrations introduce no NestJS CLI
dependency or automatic startup changes. Named connections, `forRootAsync`,
`autoLoadEntities`, and existing transaction/resource ownership remain unchanged.
For disk, stop the connection owner before the migration job opens the directory.
For S3, coordinate application writers separately: manifest CAS prevents competing
publications but does not put application replicas into maintenance mode. Stop
older incompatible replicas before migration and start compatible versions after
successful validation; use staged compatible schema releases for rolling upgrades.

## Production resource and lifecycle limits

See the [production hardening guide](../../docs/PRODUCTION-HARDENING.md) for bounded defaults, cancellation, verified maintenance, tenant trust boundaries, encrypted cursors, upgrade instructions and remaining pilot limitations. Core rejects storage adapters without bounded-read capability; destructive shared-storage garbage collection is unsupported.

## CLI project setup

Run `npx --package @duraxis/cli@latest duraxis init` to generate one source-root configuration. NestJS AppModule integration is automatic; standalone applications call the public runtime factories. See the [shared configuration API and examples](../../docs/CLI-SETUP.md) and [setup guide](../../docs/CLI-SETUP.md).

`DuraxisModule.forRoot(config)` also accepts Core shared configuration, including a named connections map. Located filesystem discovery is compared with existing feature registrations and mismatches fail explicitly. Existing feature-only `autoLoadEntities`, `forRootAsync`, injection tokens, transaction APIs and resource ownership remain compatible. Use explicit connection names for named repository/transaction injection.
