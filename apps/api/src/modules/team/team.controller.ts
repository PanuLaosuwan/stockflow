import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { TeamService } from "./team.service.js";
import { publicUser } from "./security.js";
@Controller()
export class TeamController {
  constructor(private readonly s: TeamService) {}
  @Post("auth/login") login(
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() b: unknown,
  ) {
    return this.s.login(r, res, b);
  }
  @Post("auth/logout") logout(
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.s.logout(r, res);
  }
  @Get("auth/me") async me(@Req() r: Request) {
    const u = await this.s.actor(r);
    return this.s.db.user.findUnique({
      where: { id: u.id },
      select: publicUser,
    });
  }
  @Get("users") users(@Req() r: Request) {
    return this.s.users(r);
  }
  @Post("users") createUser(@Req() r: Request, @Body() b: unknown) {
    return this.s.saveUser(r, b);
  }
  @Put("users/:id") updateUser(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return this.s.saveUser(r, b, id);
  }
  @Delete("users/:id") deleteUser(@Req() r: Request, @Param("id") id: string) {
    return this.s.deleteUser(r, id);
  }
  @Get("events") events(@Req() r: Request) {
    return this.s.events(r);
  }
  @Post("events") createEvent(@Req() r: Request, @Body() b: unknown) {
    return this.s.saveEvent(r, b);
  }
  @Put("events/:id") updateEvent(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return this.s.saveEvent(r, b, id);
  }
  @Delete("events/:id") deleteEvent(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return this.s.remove(r, id, "event", id);
  }
  @Get("events/:id/team") team(@Req() r: Request, @Param("id") id: string) {
    return this.s.team(r, id);
  }
  @Get("events/:id/workspace") workspace(
    @Req() r: Request,
    @Param("id") id: string,
  ) {
    return this.s.workspace(r, id);
  }
  @Post("events/:id/points") createPoint(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return this.s.savePoint(r, id, b);
  }
  @Put("events/:id/points/:point") updatePoint(
    @Req() r: Request,
    @Param("id") id: string,
    @Param("point") p: string,
    @Body() b: unknown,
  ) {
    return this.s.savePoint(r, id, b, p);
  }
  @Delete("events/:id/points/:point") deletePoint(
    @Req() r: Request,
    @Param("id") id: string,
    @Param("point") p: string,
  ) {
    return this.s.remove(r, id, "point", p);
  }
  @Put("events/:id/members") saveMember(
    @Req() r: Request,
    @Param("id") id: string,
    @Body() b: unknown,
  ) {
    return this.s.saveMember(r, id, b);
  }
  @Delete("events/:id/members/:member") deleteMember(
    @Req() r: Request,
    @Param("id") id: string,
    @Param("member") m: string,
  ) {
    return this.s.remove(r, id, "member", m);
  }
}
