import { Schema, model } from "mongoose";

const esquema = new Schema({
  _id: String, titular: { type: String, required: true }, qr: { type: String, required: true },
  fecha: { type: Date, default: Date.now }, administrador: String,
}, { versionKey: false });

export const CobroYape = model("CobroYape", esquema);
