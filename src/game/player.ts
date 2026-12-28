import * as THREE from 'three';
import { ProceduralTextures } from './textures';

export interface BuiltPlayer {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  updateAnimation: (walkCycle: number, speed: number, grounded: boolean) => void;
  dispose: () => void;
}

export function buildPlayerCharacter(textures: ProceduralTextures): BuiltPlayer {
  const disposables: Array<{ dispose: () => void }> = [];

  const root = new THREE.Group();
  root.name = 'PlayerCharacter_Root';
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: '#c6936c', roughness: 0.78 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: '#2b3d4a', roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#e6dfd1', roughness: 0.88 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: '#9c2c24', roughness: 0.9 }); // Yemeni shawl/shemagh accent
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#4d463a', roughness: 0.92 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#1b1a18', roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1e1916', roughness: 0.82 });
  const shadesMat = new THREE.MeshStandardMaterial({ color: '#111418', roughness: 0.15, metalness: 0.7 });

  disposables.push(skinMat, jacketMat, shirtMat, scarfMat, pantsMat, bootMat, hairMat, shadesMat);

  // Legs (pivoted at hips y = 0.86)
  const makeLeg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.86, 0);
    const thighGeo = new THREE.BoxGeometry(0.19, 0.44, 0.2);
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    g.add(thigh);

    const shinGeo = new THREE.BoxGeometry(0.16, 0.36, 0.17);
    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.position.y = -0.58;
    shin.castShadow = true;
    g.add(shin);

    const bootGeo = new THREE.BoxGeometry(0.18, 0.12, 0.28);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.8, 0.05);
    boot.castShadow = true;
    g.add(boot);

    disposables.push(thighGeo, shinGeo, bootGeo);
    return g;
  };
  const leftLeg = makeLeg(-0.12);
  const rightLeg = makeLeg(0.12);
  bodyGroup.add(leftLeg, rightLeg);

  // Torso (jacket over cream shirt)
  const torsoGeo = new THREE.BoxGeometry(0.46, 0.58, 0.26);
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.position.y = 1.16;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const shirtGeo = new THREE.BoxGeometry(0.16, 0.54, 0.275);
  const shirt = new THREE.Mesh(shirtGeo, shirtMat);
  shirt.position.y = 1.16;
  bodyGroup.add(shirt);

  // Yemeni scarf accent around shoulders
  const scarfGeo = new THREE.TorusGeometry(0.16, 0.055, 8, 16);
  scarfGeo.rotateX(Math.PI / 2);
  const scarf = new THREE.Mesh(scarfGeo, scarfMat);
  scarf.position.y = 1.45;
  bodyGroup.add(scarf);
  disposables.push(torsoGeo, shirtGeo, scarfGeo);

  // Arms (pivoted at shoulders y = 1.4)
  const makeArm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.4, 0);
    const sleeveGeo = new THREE.BoxGeometry(0.14, 0.42, 0.15);
    const sleeve = new THREE.Mesh(sleeveGeo, jacketMat);
    sleeve.position.y = -0.2;
    sleeve.castShadow = true;
    g.add(sleeve);

    const handGeo = new THREE.BoxGeometry(0.11, 0.14, 0.11);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.46;
    g.add(hand);
    disposables.push(sleeveGeo, handGeo);
    return g;
  };
  const leftArm = makeArm(-0.31);
  const rightArm = makeArm(0.31);
  bodyGroup.add(leftArm, rightArm);

  // Head + hair + sunglasses
  const headGeo = new THREE.BoxGeometry(0.28, 0.3, 0.28);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.66;
  head.castShadow = true;
  bodyGroup.add(head);

  const hairGeo = new THREE.BoxGeometry(0.3, 0.12, 0.3);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(0, 1.79, -0.01);
  bodyGroup.add(hair);

  const shadesGeo = new THREE.BoxGeometry(0.24, 0.065, 0.05);
  const shades = new THREE.Mesh(shadesGeo, shadesMat);
  shades.position.set(0, 1.67, 0.14);
  bodyGroup.add(shades);
  disposables.push(headGeo, hairGeo, shadesGeo);

  // Contact shadow disc
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.04;
  root.add(shadow);
  disposables.push(shadowGeo, shadowMat);

  const updateAnimation = (walkCycle: number, speed: number, grounded: boolean) => {
    const moveFactor = Math.min(1, speed / 5.5);
    const swing = Math.sin(walkCycle) * 0.72 * moveFactor;

    if (!grounded) {
      leftLeg.rotation.x = 0.28;
      rightLeg.rotation.x = -0.25;
      leftArm.rotation.x = -0.5;
      rightArm.rotation.x = -0.5;
      bodyGroup.position.y = 0;
      return;
    }

    leftLeg.rotation.x = swing;
    rightLeg.rotation.x = -swing;
    leftArm.rotation.x = -swing * 0.75;
    rightArm.rotation.x = swing * 0.75;
    bodyGroup.position.y = Math.abs(Math.sin(walkCycle)) * 0.045 * moveFactor;
  };

  return {
    root,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
