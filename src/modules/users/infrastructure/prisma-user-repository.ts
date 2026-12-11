import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  UserRepository,
  type NewUser,
} from '../application/user-repository.js';
import type { UserRecord } from '../domain/user.js';

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  list() {
    return this.prisma.user.findMany();
  }

  create(data: NewUser) {
    return this.prisma.user.create({ data });
  }

  update(id: string, patch: Partial<Omit<UserRecord, 'id' | 'createdAt'>>) {
    return this.prisma.user.update({ where: { id }, data: patch });
  }

  countActiveAdmins(exceptId: string) {
    return this.prisma.user.count({
      where: { role: 'ADMIN', active: true, id: { not: exceptId } },
    });
  }
}
