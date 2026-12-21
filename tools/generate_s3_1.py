"""Build S3-1 from tower 20 encounters and the v3 sheet's C/E per-boss values."""
import json
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction
from pathlib import Path

from sync_matrix_content import icon_reference, resolve_description

ROOT = Path(__file__).resolve().parents[1]
PAGE = 'https://ww.nanoka.cc/newtower/20'
DATA = 'https://static.nanoka.cc/ww/4.0.0/zh/newtower/20.json'


def read(path):
    return json.loads((ROOT / path).read_text('utf-8'))


def build():
    raw = read('data/matrix_content_20.json')
    prior = read('config/seasons/s2-4.json')
    index = {c['id']: c for c in read('data/characters.json')['entries']}
    catalog = {b['name']: b for s in read('config/boss_properties.json')['seasons'] for b in s['bosses']}
    rows = sorted(raw['waves'].values(), key=lambda w: w['wave'])
    assert raw['id'] == 20 and [w['wave'] for w in rows] == list(range(1, 16))
    name = '终焉矩阵S3-1（S3第一阶段）'
    circuits = [dict(id=k, name=c['name'], description=resolve_description(c['desc'], c['param']), **icon_reference(c['icon']))
                for k, c in sorted(raw['buffs'].items())]
    chars, bonus = [], []
    for id, effects in sorted(raw['roles'].items()):
        c = index[id]
        content = []
        for key, effect in effects.items():
            desc = resolve_description(effect['desc'], effect['param'])
            item = {'description':desc, 'sourceKey':key}
            if '额外疲劳值' in desc:
                assert 'S3第1阶段' in desc
                bonus.append(id)
                item['kind'] = 'stamina-bonus'
            content.append(item)
        chars.append(dict(id=id, name=c['name'], icon_file=c['icon_file'], enhancements=content))
    bosses = []
    for i,w in enumerate(rows[:5],1):
        old = catalog.get(w['name'])
        high = next((int(key) for key in w['tag']),None)
        props = old['specialProperties'] if old else raw['monsterProperties'][str(w['monster_info_id'])]
        if w['name'] == '无常凶鹭':
            props = [*props, '无常凶鹭被附加【恒谐·偏移】时，受到伤害最终提升30%，持续30秒。',
                     '角色受到治疗5秒内对无常凶鹭造成的伤害最终提升10%。']
        icon = old['icon_file'] if old else 'assets/bosses/T_IconMonsterHead_34033_UI.webp'
        bosses.append(dict(order=i,id=str(w['monster_id']),name=w['name'],alias=w['name'],icon_file=icon,
            specialProperties=props, resistances=dict(status='confirmed',highElement=high,source=PAGE,
            values={str(k):40 if k==high else 20 for k in range(1,7)},note='按矩阵常驻全抗20%、标注属性40%计。')))
        if w['name'] == '无常凶鹭':
            bosses[-1]['propertyGroup'] = 's3-phase1-heron'
    hp_source = read('data/s3_1_hp_source.json')
    if (hp_source['seasonId'], hp_source['towerId'], hp_source['bossOrder']) != ('s3-phase1', 20, [b['name'] for b in bosses]):
        raise ValueError('S3-1 HP source and boss order must match tower 20')
    supplied = [[Decimal(cell) for cell in row] for row in hp_source['roundHp']]
    if (hp_source["baseRounds"] != 3 or len(supplied) != 10 or any(len(row) != 5 for row in supplied)
            or any(not hp.is_finite() or hp <= 0 or hp != int(hp) for row in supplied for hp in row)
            or len(set(supplied[2])) != 1):
        raise ValueError('Expected 10 complete integer HP rows and one common R3 base')
    scores = hp_source['roundPoints']
    rules = hp_source['damageRules']
    if len(scores) != len(supplied) or any(len(row) != 5 for row in scores):
        raise ValueError('Expected ten complete rows of E-column scores')
    if [rule['fromRound'] for rule in rules] != [1, 2, 3]:
        raise ValueError('Expected rates for R1, R2 and R3 onwards')
    base = supplied[2][0]
    fraction = Decimal(hp_source['linearStepFraction'])
    waves = []
    for index in range(30 * 5):
        rd, pos = divmod(index, 5)
        source = rows[min(rd, 2) * 5 + pos]
        if source['name'] != bosses[pos]['name'] or source['round'] != min(rd+1, 3):
            raise ValueError('Rate source does not match the expected encounter')
        # Rounded tower multipliers lose precision over long HP bars.
        rate = Fraction(rules[min(rd, 2)]['chest' if pos == 4 else 'normal'])
        kill = source['kill_score']
        inferred = rd >= hp_source['baseRounds']
        # R4 position 1 is step 1; the chest is the fifth equal step of each round.
        hp = supplied[rd][pos] if not inferred else (
            base * (1 + fraction * (index - 14))
        ).quantize(Decimal(1), rounding=ROUND_HALF_UP)
        if rd < len(supplied) and hp != supplied[rd][pos]:
            raise ValueError(f'HP projection differs from the workbook at C{index+2}')
        # E already includes the chest award. F rounds an aggregate separately.
        in_sheet = rd < len(scores)
        projected = int(int(hp) * rate + Fraction(1, 2)) + kill
        points = scores[rd][pos] if in_sheet else projected
        if type(points) is not int or points <= kill:
            raise ValueError(f'Invalid full score at wave {index+1}')
        if points != projected:
            raise ValueError(f'Check the derived scoring rate against E{index+2}')
        formula = None if in_sheet else f'=ROUND({hp}*{rate},0)' + (f'+{kill}' if kill else '')
        waves.append(dict(round=rd+1, position=pos+1, maxHp=int(hp), pointsPerDamage=float(rate),
                          fullPoints=points, killBonus=kill, inferred=inferred,
                          sourceLabel='R3基数线性递增' if inferred else '表内分数',
                          hpStatus='inferred' if inferred else 'source',
                          formula=formula, sourceCell=f'E{index+2}' if in_sheet else None,
                          hpSourceCell=f'C{index+2}' if in_sheet else None))
    basis='R1—R10 按 4.0 v3 表逐只累加分数。R4 起血量以 R3 的 23,266,827 为基数，逐只增加基数的 5%，跨轮连续，四舍五入到整数并标注“推算”。R11—R30 根据表内规律推算，普通 Boss 伤害分为血量除以 960，矩阵奇藏另乘 1.1，逐只四舍五入。矩阵奇藏满分已含 1,000 击杀分。'
    return dict(schemaVersion=1,id='s3-phase1',name=name,season='S3',stage=1,towerId=20,modeName=raw['name'],
        maxRound=30,enemyLevels=[rows[i]['monster_level'] for i in (0,5,10)],enemyLevelBasis='R1—R3 使用本期各波等级，后续沿用 R3。',enemyLevelSource=DATA,
        source=PAGE,dataSource=DATA,bosses=bosses,stamina={**prior['stamina'],'bonusCharacterIds':bonus},circuits=circuits,characters=chars,
        scoring=dict(status='source-and-inferred',basis=basis,basedOnSeason='s3-phase1',sourceLabel='S3 解包血量与分数',
                     sourceData='data/s3_1_hp_source.json',rateSource='data/s3_1_hp_source.json',rounding='sheet-then-round',hpBasis=basis,
                     chestKillBonus=rows[4]['kill_score'],
                     damageRules=[dict(fromRound=r['fromRound'], normal=float(Fraction(r['normal'])),
                                       chest=float(Fraction(r['chest']))) for r in rules],waves=waves))


if __name__=='__main__':
    (ROOT/'config/seasons/s3-1.json').write_text(json.dumps(build(),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
