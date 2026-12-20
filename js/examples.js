// 内置示例，全部为虚构代码
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CodeVoiceExamples = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return [
    {
      id: 'python', name: 'Python：购物清单统计', language: 'python',
      code: [
        'def summarize(items, discount=0.0):',
        '    # 统计每类商品的金额，符号 == 和 () 在注释里保持原样',
        '    totals = {}',
        '    for item in items:',
        '        name = item["category"]',
        '        totals[name] = totals.get(name, 0) + item["price"] * item["count"]',
        '',
        '',
        '    grand = sum(totals.values()) * (1 - discount)',
        '    label = f"合计：{grand:.2f} 元 (含折扣)"',
        '    return totals, label',
        '',
        'class Cart:',
        '    def __init__(self):',
        '        self.items = []',
        '',
        '    def add(self, category, price, count=1):',
        '        self.items.append({"category": category, "price": price, "count": count})',
        ''
      ].join('\n')
    },
    {
      id: 'javascript', name: 'JavaScript：任务过滤', language: 'javascript',
      code: [
        'const isOpen = (task) => task.status !== "done" && !task.archived;',
        '',
        'function groupByOwner(tasks) {',
        '  const groups = new Map();',
        '  for (const task of tasks.filter(isOpen)) {',
        '    const key = task.owner ?? "未分配";',
        '    if (!groups.has(key)) groups.set(key, []);',
        '    groups.get(key).push(task);',
        '  }',
        '  return groups;',
        '}',
        '',
        'const describe = (task) => ' + '`' + '\${task.title} (优先级 \${task.priority ?? 0})' + '`' + ';',
        ''
      ].join('\n')
    },
    {
      id: 'java', name: 'Java：温度换算', language: 'java',
      code: [
        'public class Temperature {',
        '    /* 摄氏与华氏互转',
        '       公式里的 * 和 / 在注释中不拆读 */',
        '    public static double toFahrenheit(double celsius) {',
        '        return celsius * 9.0 / 5.0 + 32;',
        '    }',
        '',
        '    public static String describe(double celsius) {',
        '        if (celsius <= 0) {',
        '            return "结冰: <= 0";',
        '        }',
        '        return "温度 = " + celsius;',
        '    }',
        '}',
        ''
      ].join('\n')
    }
  ];
});
