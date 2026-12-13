import { expect, test } from "vitest";
import { Euler, Vector3 } from "three";
import { explode, poseBox, poseCenter } from "./explode";
import type { Vec3 } from "../lamps/types";

const box: [number[], number[]] = [[0, 2, 4], [10, 6, 20]];

test("pose centre matches three.js for flip and Euler rotations", () => {
  expect(poseCenter(box, { at: [1, 2, 3] })).toEqual([6, 6, 15]);
  expect(poseCenter(box, { at: [0, 0, 100], flip: true })).toEqual([5, -4, 88]);
  const rot: Vec3 = [90, 30, -45], at: Vec3 = [5, 6, 7];
  const want = new Vector3(5, 4, 12).applyEuler(new Euler(...(rot.map((d) => (d * Math.PI) / 180) as Vec3))).add(new Vector3(...at));
  poseCenter(box, { at, rot }).forEach((v, i) => expect(v).toBeCloseTo(want.toArray()[i], 9));
});

test("explode stacks along the vertical, lowest stays, order kept", () => {
  const o = explode([[0, 0, 300], [0, 0, 10], [0, 0, 150]]);
  expect(o[1]).toEqual([0, 0, 0]);
  expect(o[2][2]).toBeGreaterThanOrEqual(40);
  expect(o[0][2]).toBeGreaterThan(o[2][2]);
});

test("wall lamps spread out from the wall (−y); the part at the wall stays", () => {
  const o = explode([[0, -20, 85], [0, -70, 85]]);
  expect(o[0]).toEqual([0, 0, 0]);
  expect(o[1][1]).toBeLessThan(0);
  expect(explode([[1, 2, 3]])).toEqual([[0, 0, 0]]);
});

test("pose box holds every placed corner", () => {
  expect(poseBox(box, { at: [0, 0, 100], flip: true })).toEqual([[0, -6, 80], [10, -2, 96]]);
});
