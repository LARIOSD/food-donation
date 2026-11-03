import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'build/**',
      'dist/**',
      'pkg/**',
      'bundle/**',
      '.env',
      '.idea/**',
      'package-lock.json',
      'yarn.lock',
      'pnpm-lock.yaml',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none' }],
      '@typescript-eslint/no-useless-constructor': 'off',
      'max-len': ['error', {
        code: 150,
        ignoreStrings: true,
        ignoreComments: true,
        ignoreUrls: true,
        ignoreTemplateLiterals: true,
        ignoreRegExpLiterals: true,
      }],
      'no-continue': 'off',
      'no-restricted-globals': 'off',
      'no-await-in-loop': 'off',
      'no-restricted-syntax': 'off',
      'no-throw-literal': 'off',
      'no-param-reassign': 'off',
      'arrow-body-style': 'off',
      camelcase: 'off',
      radix: 'off',
      'linebreak-style': 'off',
      'space-before-function-paren': 'off',
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase', 'PascalCase'] },
        {
          selector: 'objectLiteralProperty',
          format: null,
          filter: { regex: '^([:#].*|.*[.-].*)$', match: true },
        },
        {
          selector: 'objectLiteralProperty',
          format: ['camelCase', 'snake_case', 'PascalCase', 'UPPER_CASE'],
          filter: { regex: '^([:#].*|.*[.-].*)$', match: false },
        },
        {
          selector: 'typeProperty',
          format: null,
          filter: { regex: '.*[.-].*', match: true },
        },
        {
          selector: 'typeProperty',
          format: ['camelCase', 'snake_case', 'PascalCase', 'UPPER_CASE'],
          filter: { regex: '.*[.-].*', match: false },
        },
        {
          selector: 'enumMember',
          format: ['camelCase', 'snake_case', 'PascalCase', 'UPPER_CASE'],
        },
        { selector: 'class', format: ['PascalCase'] },
        { selector: 'interface', format: ['PascalCase'] },
        { selector: 'enum', format: ['PascalCase'] },
        {
          selector: 'variable',
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'parameterProperty',
          format: ['camelCase', 'PascalCase'],
        },
        {
          selector: 'parameter',
          format: ['camelCase', 'PascalCase', 'snake_case'],
          leadingUnderscore: 'allow',
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.spec.ts', 'test/**/*.ts'],
    rules: {
      'no-undef': 'off',
      'no-unused-expressions': 'off',
      'prefer-arrow-callback': 'off',
      'func-names': 'off',
    },
  },
)
