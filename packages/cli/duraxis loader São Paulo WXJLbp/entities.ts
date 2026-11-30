import { Entity, PrimaryColumn, Column } from "@duraxis/orm";
import { value } from "./nested/value.js";
@Entity("users") export class User { @PrimaryColumn({ type: "string" }) id!: string; @Column({ type: "string" }) name!: string; static value = value; static async loadLater() { return (await import("./late.js")).late; } }