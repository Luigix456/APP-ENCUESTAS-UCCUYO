import economicas from '../../assets/academic-units/economicas.svg';
import medicas from '../../assets/academic-units/medicas.svg';
import derechoSociales from '../../assets/academic-units/derecho-sociales.svg';
import quimicasTecnologicas from '../../assets/academic-units/quimicas-tecnologicas.svg';
import filosofiaHumanidades from '../../assets/academic-units/filosofia-humanidades.svg';
import educacion from '../../assets/academic-units/educacion.svg';
import seguridad from '../../assets/academic-units/seguridad.svg';
import institutosSuperiores from '../../assets/academic-units/institutos-superiores.svg';
import culturaReligiosaPastoral from '../../assets/academic-units/cultura-religiosa-pastoral.svg';
import type { AcademicUnitDto } from '../../types/academicCatalog';
import './AcademicUnitIcon.css';

const icons: Readonly<Record<string, { source: string; name: string }>> = {
  'economicas': { source: economicas, name: 'Facultad de Ciencias Económicas y Empresariales' },
  'medicas': { source: medicas, name: 'Facultad de Ciencias Médicas' },
  'derecho-sociales': { source: derechoSociales, name: 'Facultad de Derecho y Ciencias Sociales' },
  'quimicas-tecnologicas': { source: quimicasTecnologicas, name: 'Facultad de Ciencias Químicas y Tecnológicas' },
  'filosofia-humanidades': { source: filosofiaHumanidades, name: 'Facultad de Filosofía y Humanidades' },
  'educacion': { source: educacion, name: 'Facultad de Educación' },
  'seguridad': { source: seguridad, name: 'Escuela de Seguridad' },
  'institutos-superiores': { source: institutosSuperiores, name: 'Institutos Superiores de Formación' },
  'cultura-religiosa-pastoral': { source: culturaReligiosaPastoral, name: 'Escuela de Cultura Religiosa y Pastoral' }
};

function normalizeUnitName(name: string): string {
  return name.normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\bcs\.\s*/g, 'ciencias ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function AcademicUnitIcon({ unit }: { unit: Pick<AcademicUnitDto, 'code' | 'name'> }) {
  const code = unit.code.trim().toLowerCase();
  const icon = Object.hasOwn(icons, code)
    ? icons[code]
    : Object.values(icons).find((entry) => normalizeUnitName(entry.name) === normalizeUnitName(unit.name));

  if (!icon) return null;

  return <img alt="" className="academic-unit-icon" height={52} src={icon.source} width={52} />;
}
