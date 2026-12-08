import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { CommercialProcessResolver } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.resolver';

it('passes the authenticated GraphQL context through the resolver validation pipe', async () => {
  const [metatype] = Reflect.getMetadata(
    'design:paramtypes',
    CommercialProcessResolver.prototype,
    'inconnectCommercialRecordState',
  );
  const context = { req: { workspaceMemberId: 'authenticated-member' } };

  expect(metatype).toBe(Object);
  await expect(
    new ResolverValidationPipe().transform(context, {
      metatype,
      type: 'custom',
    }),
  ).resolves.toBe(context);
});
