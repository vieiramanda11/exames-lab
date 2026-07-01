import { NotFoundException } from '@nestjs/common';

export interface CrudDelegate {
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  findMany(args?: Record<string, unknown>): Promise<unknown[]>;
  findFirst(args: Record<string, unknown>): Promise<unknown | null>;
  update(args: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }): Promise<unknown>;
  delete(args: { where: Record<string, unknown> }): Promise<unknown>;
}

export abstract class BaseCrudService<TModel> {
  constructor(
    protected readonly delegate: CrudDelegate,
    protected readonly entityName: string,
  ) {}

  findAll(): Promise<TModel[]> {
    return this.delegate.findMany({
      orderBy: { createdAt: 'desc' },
    }) as Promise<TModel[]>;
  }

  async findOne(id: string): Promise<TModel> {
    const record = await this.delegate.findFirst({ where: { id } });
    if (!record) throw new NotFoundException(`${this.entityName} not found.`);
    return record as TModel;
  }

  create(data: Record<string, unknown>): Promise<TModel> {
    return this.delegate.create({ data }) as Promise<TModel>;
  }

  async update(id: string, data: Record<string, unknown>): Promise<TModel> {
    await this.findOne(id);
    return this.delegate.update({ where: { id }, data }) as Promise<TModel>;
  }

  async remove(id: string): Promise<TModel> {
    await this.findOne(id);
    return this.delegate.delete({ where: { id } }) as Promise<TModel>;
  }
}
