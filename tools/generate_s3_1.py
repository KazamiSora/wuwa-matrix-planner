"""Build S3-1 from the shipped Nanoka tower snapshot and the S2 progression rule."""
import json
from decimal import Decimal, ROUND_FLOOR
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
        icon = old['icon_file'] if old else 'assets/bosses/T_IconMonsterHead_34033_UI.webp'
        bosses.append(dict(order=i,id=str(w['monster_id']),name=w['name'],alias=w['name'],icon_file=icon,
            specialProperties=props, resistances=dict(status='confirmed',highElement=high,source=PAGE,
            values={str(k):40 if k==high else 20 for k in range(1,7)},note='按矩阵常驻全抗20%、标注属性40%计。')))
    waves=[]
    base = Decimal(str(prior['scoring']['waves'][14]['maxHp']))
    step = Decimal(str(prior['scoring']['waves'][15]['maxHp']))-base
    for n in range(150):
        rd,pos=divmod(n,5)
        rate=Decimal(str(rows[min(rd,2)*5+pos]['damega_rate']))/1_000_000
        kill=rows[min(rd,2)*5+pos]['kill_score']
        if n<15:
            w=rows[n]
            assert w['round']==rd+1 and w['name']==bosses[pos]['name']
            hp,points,status,formula=w['estimated_hp'],w['max_points'],'estimated',None
        else:
            hp=base+step*(n-14)
            points=int((hp*rate).to_integral_value(rounding=ROUND_FLOOR))+kill
            formula=f'=FLOOR({hp}*{rate},1)+{kill}'
            hp=float(hp)
            status='rule' if rd<15 else 'inferred'
        waves.append(dict(round=rd+1,position=pos+1,maxHp=hp,pointsPerDamage=float(rate),fullPoints=points,
                          sourceLabel='本期积分上限' if n<15 else 'S2递增规则',killBonus=kill,inferred=rd>=15,hpStatus=status,formula=formula,sourceCell=None))
    basis='R1—R3 使用本期积分上限，血量为估算值；R4—R30 按 S2 同位次的血量递增及计分规则延伸，R16 起标注“推算”。宝箱满分已含击杀奖励 1,000 分。'
    return dict(schemaVersion=1,id='s3-phase1',name=name,season='S3',stage=1,towerId=20,modeName=raw['name'],
        maxRound=30,enemyLevels=[rows[i]['monster_level'] for i in (0,5,10)],enemyLevelBasis='R1—R3 使用本期各波等级，后续沿用 R3。',enemyLevelSource=DATA,
        source=PAGE,dataSource=DATA,bosses=bosses,stamina={**prior['stamina'],'bonusCharacterIds':bonus},circuits=circuits,characters=chars,
        scoring=dict(status='source-and-inferred',basis=basis,basedOnSeason='s2-phase4',sourceLabel='本期与S2规则',
                     sourceData='data/matrix_content_20.json',rounding='floor-per-boss',hpBasis=basis,
                     chestKillBonus=1000,damageRules=prior['scoring']['damageRules'],waves=waves))


if __name__=='__main__':
    (ROOT/'config/seasons/s3-1.json').write_text(json.dumps(build(),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
