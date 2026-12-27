import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_FILTER, APP_GUARD, APP_PIPE, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DomainExceptionFilter } from '../../common/errors/domain-exception.filter';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { ClerkTokenVerifier } from '../auth/clerk-token.verifier';
import { ROLES_KEY } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UsersService } from '../users/users.service';
import { AdminProductsController } from './admin-products.controller';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

const controllers = [
  CategoriesController,
  ProductsController,
  AdminProductsController,
];

function adminRoutes(): { method: string; path: string }[] {
  const reflector = new Reflector();
  const routes: { method: string; path: string }[] = [];

  for (const controller of controllers) {
    const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      if (name === 'constructor') continue;
      const handler = controller.prototype[name] as () => unknown;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as
        RequestMethod | undefined;
      if (method === undefined) continue;

      const roles = reflector.getAllAndOverride<string[] | undefined>(
        ROLES_KEY,
        [handler, controller],
      );
      if (!roles?.includes('ADMIN')) continue;

      const sub = Reflect.getMetadata(PATH_METADATA, handler) as string;
      const path = `/${base}/${sub}`
        .replace(/\/+/g, '/')
        .replace(/:\w+/g, 'x')
        .replace(/(.)\/$/, '$1');
      routes.push({ method: RequestMethod[method].toLowerCase(), path });
    }
  }
  return routes;
}

const routes = adminRoutes();

describe('catalog admin authorization', () => {
  let app: INestApplication<App>;

  const call = (method: string, path: string, token?: string): request.Test => {
    const agent = request(app.getHttpServer()) as unknown as Record<
      string,
      (p: string) => request.Test
    >;
    const req = agent[method](path);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    const verify = jest.fn((token: string) => {
      if (token === 'admin')
        return Promise.resolve({
          sub: 'user_admin',
          metadata: { role: 'admin' },
        });
      if (token === 'customer')
        return Promise.resolve({
          sub: 'user_customer',
          metadata: { role: 'customer' },
        });
      return Promise.reject(new Error('invalid token'));
    });

    const moduleRef = await Test.createTestingModule({
      controllers,
      providers: [
        { provide: ClerkTokenVerifier, useValue: { verify } },
        { provide: ProductsService, useValue: {} },
        {
          provide: CategoriesService,
          useValue: { getTree: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: UsersService,
          useValue: { ensureUser: jest.fn().mockResolvedValue({ id: 'u1' }) },
        },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_FILTER, useClass: DomainExceptionFilter },
        { provide: APP_GUARD, useClass: ClerkAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('found the admin routes', () => {
    expect(routes.length).toBeGreaterThanOrEqual(8);
  });

  it.each(routes)(
    'customer gets 403 on $method $path',
    async ({ method, path }) => {
      await call(method, path, 'customer').expect(403);
    },
  );

  it.each(routes)(
    'anonymous gets 401 on $method $path',
    async ({ method, path }) => {
      await call(method, path).expect(401);
    },
  );

  it.each(routes)(
    'admin is not blocked on $method $path',
    async ({ method, path }) => {
      const res = await call(method, path, 'admin');
      expect([401, 403]).not.toContain(res.status);
    },
  );

  it('keeps public catalog routes open to guests', async () => {
    await call('get', '/categories').expect(200);
  });
});
