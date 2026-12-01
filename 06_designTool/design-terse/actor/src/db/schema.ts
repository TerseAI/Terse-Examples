import { real, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const frames = sqliteTable("frames", {
    id: text().primaryKey(),
    html: text().notNull(),
    x: real().notNull(),
    y: real().notNull(),
    width: real().notNull().default(1440),
    height: real().notNull().default(1024),
})
